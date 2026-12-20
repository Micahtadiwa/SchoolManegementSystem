// The signed-in user's own children (GET /api/my-children). Photo links come
// back as signed paths; they become full URLs here.
import { resolveImageUrl } from '@smc/shared';
import { api, API_URL } from './apiClient.js';

export const myChildrenService = {
  get: () =>
    api.myChildren().then((r) => ({ ...r, children: r.children.map((c) => ({ ...c, photoUrl: resolveImageUrl(API_URL, c.photoUrl) })) })),
};
