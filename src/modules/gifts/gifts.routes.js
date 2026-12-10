import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { uploadSingleImage } from '../../middleware/upload.js';
import { validate } from '../../middleware/validate.js';
import * as giftsController from './gifts.controller.js';
import {
  createGiftSchema,
  giftIdParamSchema,
  listGiftsSchema,
  updateGiftSchema,
} from './gifts.schema.js';

const router = Router();

router.use(requireAuth);

router.get('/', validate(listGiftsSchema), giftsController.list);
router.get('/:id', validate(giftIdParamSchema), giftsController.getById);
router.post('/', uploadSingleImage('image'), validate(createGiftSchema), giftsController.create);
router.patch(
  '/:id',
  uploadSingleImage('image'),
  validate(updateGiftSchema),
  giftsController.update
);
router.delete('/:id', validate(giftIdParamSchema), giftsController.remove);

export default router;
