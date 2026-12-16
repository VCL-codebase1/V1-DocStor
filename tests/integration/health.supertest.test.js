/**
 * Integration/API test placeholder using Supertest.
 * Replace `app` with the real server/app export once the backend scaffold exists.
 *
 * const request = require('supertest');
 * const { app } = require('../../src/app');
 */
describe('integration (supertest) scaffold', () => {
  test('placeholder - wire supertest against the app', async () => {
    // Example:
    // const res = await request(app).get('/health');
    // expect(res.status).toBe(200);
    // expect(res.body.status).toBe('ok');
    expect(typeof require('supertest')).toBe('function');
  });
});
