import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as occasionsController from './occasions.controller.js';
import {
  createOccasionSchema,
  listOccasionsSchema,
  occasionIdParamSchema,
  updateOccasionSchema,
} from './occasions.schema.js';

const router = Router();

router.use(requireAuth);

router.get('/', validate(listOccasionsSchema), occasionsController.list);
router.get('/:id', validate(occasionIdParamSchema), occasionsController.getById);
router.post('/', validate(createOccasionSchema), occasionsController.create);
router.patch('/:id', validate(updateOccasionSchema), occasionsController.update);
router.delete(
  '/:id',
  validate({ params: occasionIdParamSchema.params }),
  occasionsController.remove
);

export default router;
