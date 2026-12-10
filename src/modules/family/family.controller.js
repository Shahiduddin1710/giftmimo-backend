import { sendSuccess } from '../../utils/response.js';
import * as familyService from './family.service.js';

export async function list(req, res) {
  const profiles = await familyService.listFamilyProfiles(req.user.id);
  return sendSuccess(res, { profiles });
}

export async function create(req, res) {
  const profile = await familyService.createFamilyProfile(req.user.id, req.body);
  return sendSuccess(res, { profile }, 201, 'Family profile created');
}

export async function update(req, res) {
  const profile = await familyService.updateFamilyProfile(
    req.user.id,
    req.validated.params.id,
    req.body
  );
  return sendSuccess(res, { profile }, 200, 'Family profile updated');
}

export async function remove(req, res) {
  await familyService.deleteFamilyProfile(req.user.id, req.validated.params.id);
  return sendSuccess(res, { deleted: true }, 200, 'Family profile deleted');
}
