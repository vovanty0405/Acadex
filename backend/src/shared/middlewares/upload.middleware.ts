import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { env } from '../../config/env';
import { BadRequestError } from '../errors/app-error';

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.docx', '.md', '.markdown', '.txt']);

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/markdown',
  'text/plain',
  'application/octet-stream', // Windows curl / browsers sometimes send generic MIME for .md/.docx
]);

const resolvedUploadDir = path.resolve(env.UPLOAD_DIR);
fs.mkdirSync(resolvedUploadDir, { recursive: true });

export function normalizeUploadedFilename(originalname: string): string {
  // Busboy/Multer decodes multipart UTF-8 filenames as latin1 by default; repair UTF-8 mojibake cleanly
  if (/[^\x00-\x7f]/.test(originalname)) {
    const decoded = Buffer.from(originalname, 'latin1').toString('utf8');
    if (!decoded.includes('\uFFFD')) {
      return decoded;
    }
  }
  return originalname;
}

export function deriveTitleFromFilename(originalname: string): string {
  const safeName = normalizeUploadedFilename(originalname);
  const withoutExt = safeName.replace(/\.[^.]+$/, '');
  const cleaned = withoutExt.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  const title = cleaned.length >= 2 ? cleaned : safeName.trim() || 'Tài liệu chưa đặt tên';
  return title.slice(0, 255);
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(resolvedUploadDir, { recursive: true });
    cb(null, resolvedUploadDir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const fileFilter: multer.Options['fileFilter'] = (_req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  const mime = file.mimetype.toLowerCase();

  if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIME_TYPES.has(mime)) {
    cb(
      new BadRequestError(
        `Unsupported file type (${ext || 'unknown'}). Allowed: .pdf, .docx, .md, .txt`,
      ),
    );
    return;
  }

  cb(null, true);
};

export const documentUploadMiddleware = multer({
  storage,
  limits: {
    fileSize: env.MAX_UPLOAD_FILE_SIZE_MB * 1024 * 1024,
    files: 1,
  },
  fileFilter,
});

export const MAX_BATCH_UPLOAD_FILES = 20;

export const documentBatchUploadMiddleware = multer({
  storage,
  limits: {
    fileSize: env.MAX_UPLOAD_FILE_SIZE_MB * 1024 * 1024,
    files: MAX_BATCH_UPLOAD_FILES,
  },
  fileFilter,
});
