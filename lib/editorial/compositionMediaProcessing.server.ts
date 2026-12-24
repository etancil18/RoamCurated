import 'server-only'

import { execFile } from 'node:child_process'
import {
  mkdtemp,
  writeFile,
  readFile,
  stat,
  rm,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

import sharp from 'sharp'
import convertHeic from 'heic-convert'
import { fileTypeFromBuffer } from 'file-type'
import { z } from 'zod'

import {
  EDITORIAL_MEDIA_LIMITS,
  EDITORIAL_MEDIA_SOURCE_MIME_TYPES,
} from '@/lib/editorial/compositionContracts'

const execFileAsync = promisify(execFile)

const FFMPEG_PATH = path.join(
  process.cwd(),
  'node_modules',
  'ffmpeg-static',
  'ffmpeg',
)

const FFPROBE_PATH = path.join(
  process.cwd(),
  'node_modules',
  '@derhuerst',
  'ffprobe-static',
  'ffprobe',
)

const MAXIMUM_IMAGE_PIXELS = 50_000_000
const MAXIMUM_IMAGE_EDGE = 1920

type ProcessedEditorialMedia = {
  buffer: Buffer
  mimeType: 'image/webp' | 'video/mp4'
  width: number
  height: number
  durationSeconds?: number
  poster?: Buffer
}

// ============================================================
// ORIGINAL FILE VALIDATION
// ============================================================

function isHeicMimeType(value: string) {
  return value === 'image/heic' ||
    value === 'image/heif'
}

export async function validateEditorialOriginal(
  buffer: Buffer,
  declaredMimeType: string,
) {
  if (
    buffer.length === 0 ||
    buffer.length >
      EDITORIAL_MEDIA_LIMITS.maximumOriginalBytes
  ) {
    throw new Error('Invalid original media size.')
  }

  if (
    !EDITORIAL_MEDIA_SOURCE_MIME_TYPES.some(
      (mimeType) => mimeType === declaredMimeType,
    )
  ) {
    throw new Error(
      'Unsupported original media format.',
    )
  }

  const detected = await fileTypeFromBuffer(buffer)

  if (!detected) {
    throw new Error(
      'Could not identify the original media format.',
    )
  }

  const matches =
    detected.mime === declaredMimeType ||
    (
      isHeicMimeType(detected.mime) &&
      isHeicMimeType(declaredMimeType)
    )

  if (!matches) {
    throw new Error(
      'The uploaded file does not match its declared format.',
    )
  }
}

// ============================================================
// PHOTOGRAPHY — WEBP NORMALIZATION
// ============================================================

async function processImage(
  original: Buffer,
  mimeType: string,
): Promise<ProcessedEditorialMedia> {
  const metadata = await sharp(original, {
    limitInputPixels: MAXIMUM_IMAGE_PIXELS,
  }).metadata()

  if (
    !metadata.width ||
    !metadata.height ||
    metadata.width * metadata.height >
      MAXIMUM_IMAGE_PIXELS
  ) {
    throw new Error(
      'Unsupported editorial image dimensions.',
    )
  }

  let input = original

  // iPhone HEIC / HEIF decoding.
  if (isHeicMimeType(mimeType)) {
    const converted = await convertHeic({
      buffer: original,
      format: 'PNG',
    })

    input = Buffer.from(converted)
  }

  const { data, info } = await sharp(input, {
    limitInputPixels: MAXIMUM_IMAGE_PIXELS,
  })
    .autoOrient()
    .resize({
      width: MAXIMUM_IMAGE_EDGE,
      height: MAXIMUM_IMAGE_EDGE,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({
      quality: 87,
      effort: 4,
    })
    .toBuffer({
      resolveWithObject: true,
    })

  if (
    data.length === 0 ||
    data.length >
      EDITORIAL_MEDIA_LIMITS.maximumProcessedBytes
  ) {
    throw new Error(
      'The processed editorial image is too large.',
    )
  }

  return {
    buffer: data,
    mimeType: 'image/webp',
    width: info.width,
    height: info.height,
  }
}

// ============================================================
// VIDEO — INSPECT SOURCE AND OUTPUT
// ============================================================

const probeSchema = z.object({
  streams: z.array(
    z.object({
      index: z.number().int().nonnegative(),
      codec_name: z.string(),
      width: z.number().int().positive(),
      height: z.number().int().positive(),
      pix_fmt: z.string().optional(),
      color_transfer: z.string().optional(),
      disposition: z.object({
        attached_pic: z.number().optional(),
      }).optional(),
    }),
  ).min(1),

  format: z.object({
    duration: z.coerce.number().positive(),
  }),
})

async function probeVideo(
  filePath: string,
  demuxer: 'mov' | 'matroska',
) {
  const { stdout } = await execFileAsync(
    FFPROBE_PATH,
    [
      '-v', 'error',
      '-protocol_whitelist', 'file',
      '-f', demuxer,
      '-select_streams', 'v:0',
      '-show_streams',
      '-show_format',
      '-of', 'json',
      filePath,
    ],
    {
      encoding: 'utf8',
      timeout: 15_000,
      maxBuffer: 1024 * 1024,
    },
  )

  const parsed = probeSchema.parse(
    JSON.parse(stdout),
  )

  return {
    stream: parsed.streams[0],
    duration: parsed.format.duration,
  }
}

// ============================================================
// VIDEO — MP4 / H.264 NORMALIZATION
//
// Supports portrait and landscape orientation.
// Converts recognized HDR video to SDR.
// Retains the source audio when present.
// ============================================================

async function processVideo(
  original: Buffer,
  mimeType: string,
): Promise<ProcessedEditorialMedia> {
  const directory = await mkdtemp(
    path.join(tmpdir(), 'roam-editorial-'),
  )

  const sourcePath = path.join(
    directory,
    'original',
  )

  const outputPath = path.join(
    directory,
    'video.mp4',
  )

  const posterPath = path.join(
    directory,
    'poster.png',
  )

  try {
    await writeFile(sourcePath, original)

    const demuxer =
      mimeType === 'video/webm'
        ? 'matroska'
        : 'mov'

    const source = await probeVideo(
      sourcePath,
      demuxer,
    )

    if (
      source.stream.disposition?.attached_pic === 1
    ) {
      throw new Error(
        'The uploaded file does not contain a supported video stream.',
      )
    }

    if (
      source.duration >
        EDITORIAL_MEDIA_LIMITS.maximumVideoDurationSeconds
    ) {
      throw new Error(
        'Editorial videos must be 60 seconds or shorter.',
      )
    }

    if (
      source.stream.width > 4096 ||
      source.stream.height > 4096
    ) {
      throw new Error(
        'Editorial video resolution exceeds the supported limit.',
      )
    }

    const isHdr =
      source.stream.color_transfer === 'smpte2084' ||
      source.stream.color_transfer === 'arib-std-b67'

    const resizeFilter = [
      "scale=w='if(gte(iw,ih),min(iw,1920),min(iw,1080))'",
      ":h='if(gte(iw,ih),min(ih,1080),min(ih,1920))'",
      ':force_original_aspect_ratio=decrease',
      ':force_divisible_by=2',
      ',fps=30,setsar=1',
    ].join('')

    const hdrFilter = [
      'format=yuv420p10le',
      'zscale=t=linear:npl=100',
      'format=gbrpf32le',
      'zscale=p=bt709',
      'tonemap=tonemap=hable:desat=0',
      'zscale=t=bt709:m=bt709:r=tv',
      'format=yuv420p',
    ].join(',')

    const videoFilter = isHdr
      ? `${resizeFilter},${hdrFilter}`
      : resizeFilter

    await execFileAsync(
      FFMPEG_PATH,
      [
        '-hide_banner',
        '-loglevel', 'error',
        '-nostdin',

        '-protocol_whitelist', 'file',
        '-f', demuxer,
        '-i', sourcePath,

        '-map', `0:${source.stream.index}`,
        '-map', '0:a:0?',

        '-map_metadata', '-1',
        '-map_chapters', '-1',

        '-vf', videoFilter,

        '-c:v', 'libx264',
        '-pix_fmt', 'yuv420p',
        '-preset', 'veryfast',
        '-crf', '23',
        '-maxrate', '5M',
        '-bufsize', '10M',
        '-threads', '2',

        ...(isHdr
          ? [
              '-colorspace', 'bt709',
              '-color_primaries', 'bt709',
              '-color_trc', 'bt709',
            ]
          : []),

        '-c:a', 'aac',
        '-b:a', '128k',

        '-movflags', '+faststart',

        '-y',
        outputPath,
      ],
      {
        timeout: 150_000,
        maxBuffer: 1024 * 1024,
      },
    )

    const outputStat = await stat(outputPath)

    if (
      outputStat.size === 0 ||
      outputStat.size >
        EDITORIAL_MEDIA_LIMITS.maximumProcessedBytes
    ) {
      throw new Error(
        'The processed editorial video is too large.',
      )
    }

    // Verify the actual output rather than assuming
    // successful conversion produced a suitable file.

    const processed = await probeVideo(
      outputPath,
      'mov',
    )

    const { width, height } = processed.stream

    if (
      processed.stream.codec_name !== 'h264' ||
      processed.stream.pix_fmt !== 'yuv420p' ||
      Math.max(width, height) >
        EDITORIAL_MEDIA_LIMITS.maximumVideoLongEdge ||
      Math.min(width, height) >
        EDITORIAL_MEDIA_LIMITS.maximumVideoShortEdge ||
      processed.duration >
        EDITORIAL_MEDIA_LIMITS.maximumVideoDurationSeconds
    ) {
      throw new Error(
        'The processed video does not satisfy editorial media requirements.',
      )
    }

    // ========================================================
    // VIDEO POSTER — FIRST FRAME OF PROCESSED VIDEO
    // ========================================================

    await execFileAsync(
      FFMPEG_PATH,
      [
        '-hide_banner',
        '-loglevel', 'error',
        '-nostdin',

        '-protocol_whitelist', 'file',
        '-f', 'mov',
        '-i', outputPath,

        '-frames:v', '1',
        '-an',

        '-y',
        posterPath,
      ],
      {
        timeout: 20_000,
        maxBuffer: 1024 * 1024,
      },
    )

    const poster = await sharp(posterPath)
      .resize({
        width: 1280,
        height: 1280,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({
        quality: 85,
      })
      .toBuffer()

    return {
      buffer: await readFile(outputPath),
      mimeType: 'video/mp4',
      width,
      height,
      durationSeconds: processed.duration,
      poster,
    }
  } finally {
    await rm(directory, {
      recursive: true,
      force: true,
    }).catch(() => undefined)
  }
}

// ============================================================
// PUBLIC SERVER PROCESSING CONTRACT
// ============================================================

export async function processEditorialMedia(
  original: Buffer,
  mimeType: string,
): Promise<ProcessedEditorialMedia> {
  await validateEditorialOriginal(
    original,
    mimeType,
  )

  if (mimeType.startsWith('image/')) {
    return processImage(
      original,
      mimeType,
    )
  }

  if (mimeType.startsWith('video/')) {
    return processVideo(
      original,
      mimeType,
    )
  }

  throw new Error(
    'Unsupported editorial media type.',
  )
}