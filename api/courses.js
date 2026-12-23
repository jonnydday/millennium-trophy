import { blobStore, handlers } from '../lib/courses.js';

export const { GET, PUT } = handlers(blobStore);
