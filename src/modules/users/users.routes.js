import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { uploadSingleImage } from '../../middleware/upload.js';
import { validate } from '../../middleware/validate.js';
import * as usersController from './users.controller.js';
import { changePasswordSchema, updateProfileSchema } from './users.schema.js';

const router = Router();

router.use(requireAuth);

router.get('/me', usersController.getMe);
router.patch('/me', validate(updateProfileSchema), usersController.updateMe);
router.post('/me/avatar', uploadSingleImage('image'), usersController.uploadAvatar);
router.delete('/me/avatar', usersController.deleteAvatar);
router.post('/me/change-password', validate(changePasswordSchema), usersController.changePassword);
router.delete('/me', usersController.deleteMe);

export default router;
