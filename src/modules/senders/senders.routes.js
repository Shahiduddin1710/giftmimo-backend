import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as sendersController from './senders.controller.js';
import {
  createSenderSchema,
  listSendersSchema,
  senderDetailSchema,
  updateSenderSchema,
} from './senders.schema.js';

const router = Router();

router.use(requireAuth);

router.get('/', validate(listSendersSchema), sendersController.list);
router.get('/:id', validate(senderDetailSchema), sendersController.getById);
router.post('/', validate(createSenderSchema), sendersController.create);
router.patch('/:id', validate(updateSenderSchema), sendersController.update);
router.delete('/:id', validate({ params: senderDetailSchema.params }), sendersController.remove);

export default router;
