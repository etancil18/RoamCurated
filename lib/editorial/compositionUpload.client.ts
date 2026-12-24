'use client'

import { createBrowserClient } from '@supabase/ssr'

import {
  EDITORIAL_MEDIA_LIMITS,
  EDITORIAL_MEDIA_SOURCE_MIME_TYPES,
} from '@/lib/editorial/compositionContracts'

// ============================================================
// COMPOSABLE EDITIONS — SOURCE FORMAT DETECTION
// ============================================================

const MIME_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
  mov: 'video/quicktime',
  mp4: 'video/mp4',
  webm: 'video/webm',
}

function isSupportedMimeType(value: string) {
  return EDITORIAL_MEDIA_SOURCE_MIME_TYPES.some(
    (mimeType) => mimeType === value,
  )
}

export function getEditorialSourceMimeType(
  file: File,
): string {
  const declaredType =
    file.type.trim().toLowerCase()

  if (isSupportedMimeType(declaredType)) {
    return declaredType
  }

  // Some iPhone and browser file pickers do not
  // supply a recognized MIME type.
  if (
    declaredType === '' ||
    declaredType === 'application/octet-stream'
  ) {
    const extension =
      file.name.split('.').pop()?.toLowerCase() ?? ''

    const inferredType = MIME_BY_EXTENSION[extension]

    if (
      inferredType &&
      isSupportedMimeType(inferredType)
    ) {
      return inferredType
    }
  }

  throw new Error(
    'This editorial media format is not supported.',
  )
}

type EditorialUploadInput = {
  editionId: string
  revisionId: string
  expectedEditVersion: number
  file: File
}

type UploadAuthorization = {
  assetId: string
  bucket: string
  path: string
  token: string
  mimeType: string
}

// ============================================================
// COMPOSABLE EDITIONS — DIRECT STORAGE UPLOAD
// ============================================================

export async function uploadEditorialMedia({
  editionId,
  revisionId,
  expectedEditVersion,
  file,
}: EditorialUploadInput): Promise<{
  assetId: string
  mimeType: string
}> {
  if (file.size <= 0) {
    throw new Error('The selected file is empty.')
  }

  if (
    file.size >
    EDITORIAL_MEDIA_LIMITS.maximumOriginalBytes
  ) {
    throw new Error(
      'Editorial media must be 50 MB or smaller.',
    )
  }

  const mimeType = getEditorialSourceMimeType(file)

  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL

  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseKey) {
    throw new Error(
      'Supabase browser configuration is unavailable.',
    )
  }

  const response = await fetch(
    `/api/venue-admin/editorial/${encodeURIComponent(editionId)}/composition/media/upload`,
    {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        revisionId,
        expectedEditVersion,
        mimeType,
        fileSizeBytes: file.size,
      }),
    },
  )

  if (!response.ok) {
    const result = await response.json().catch(() => null)

    throw new Error(
      result?.error ?? 'Could not authorize media upload.',
    )
  }

  const authorization =
    await response.json() as UploadAuthorization

  const supabase = createBrowserClient(
    supabaseUrl,
    supabaseKey,
  )

  // Normalize the declared MIME type for Storage.
  // This does not convert or validate the file contents.

  const uploadFile =
    file.type === mimeType
      ? file
      : new File(
          [file],
          file.name,
          { type: mimeType },
        )

  const { error } = await supabase.storage
    .from(authorization.bucket)
    .uploadToSignedUrl(
      authorization.path,
      authorization.token,
      uploadFile,
      {
        contentType: mimeType,
      },
    )

  if (error) {
    throw new Error(
      `Editorial media upload failed: ${error.message}`,
    )
  }

  return {
    assetId: authorization.assetId,
    mimeType,
  }
}