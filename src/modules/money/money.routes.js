import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as moneyController from './money.controller.js';
import {
  createMoneySchema,
  listMoneySchema,
  moneyIdParamSchema,
  summaryMoneySchema,
  updateMoneySchema,
} from './money.schema.js';

const router = Router();

router.use(requireAuth);

router.get('/summary', validate(summaryMoneySchema), moneyController.summary);
router.get('/', validate(listMoneySchema), moneyController.list);
router.get('/:id', validate(moneyIdParamSchema), moneyController.getById);
router.post('/', validate(createMoneySchema), moneyController.create);
router.patch('/:id', validate(updateMoneySchema), moneyController.update);
router.delete('/:id', validate(moneyIdParamSchema), moneyController.remove);

export default router;
