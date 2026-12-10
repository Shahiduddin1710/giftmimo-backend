import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as familyController from './family.controller.js';
import {
  createFamilyProfileSchema,
  familyProfileIdParamSchema,
  updateFamilyProfileSchema,
} from './family.schema.js';

const router = Router();

router.use(requireAuth);

router.get('/', familyController.list);
router.post('/', validate(createFamilyProfileSchema), familyController.create);
router.patch('/:id', validate(updateFamilyProfileSchema), familyController.update);
router.delete('/:id', validate(familyProfileIdParamSchema), familyController.remove);

export default router;
