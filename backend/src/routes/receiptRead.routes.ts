import { Router } from 'express';
import { readFile, unlink } from 'node:fs/promises';
import { authenticateToken, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { fixedWindowLimit } from '../middlewares/security.middleware';
import { uploadReceiptImage, validateReceiptImage } from '../middlewares/upload.middleware';
import { AiReaderError, aiReaderEnabled, readReceiptWithAi } from '../services/receiptAi.service';

const router = Router();
// Plan gratuito: un límite por persona evita que una sola cuenta agote la cuota diaria de la empresa.
const perUser = fixedWindowLimit(60, 3600_000, req => `ai:${(req as AuthenticatedRequest).user?.userId ?? req.ip}`);

router.get('/read/status', authenticateToken, (_req, res) => { res.json({ available: aiReaderEnabled() }); });

router.post('/read', authenticateToken, perUser, uploadReceiptImage.single('image'), validateReceiptImage, async (req: AuthenticatedRequest, res) => {
  const file = req.file;
  try {
    if (!file) { res.status(400).json({ message: 'Adjunta la foto de la boleta.' }); return; }
    const reading = await readReceiptWithAi(await readFile(file.path), file.mimetype);
    res.json({ available: true, reading });
  } catch (error) {
    const code = error instanceof AiReaderError ? error.code : 'AI_FAILED';
    const messages = {
      AI_DISABLED: 'La lectura avanzada no está activada.',
      AI_BUSY: 'La lectura avanzada alcanzó su límite por ahora. Se usa la lectura del equipo.',
      AI_FAILED: 'La lectura avanzada no respondió. Se usa la lectura del equipo.',
    };
    res.status(code === 'AI_DISABLED' ? 503 : code === 'AI_BUSY' ? 429 : 502).json({ available: false, code, message: messages[code] });
  } finally {
    if (file) await unlink(file.path).catch(() => {});
  }
});

export default router;
