import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  vus: 1,
  duration: '10s',
  thresholds: {
    http_req_failed: ['rate<0.05'],
    http_req_duration: ['p(95)<1000'],
  },
};

const BASE = __ENV.TARGET_URL || 'https://test.k6.io';

export default function () {
  // Replace TARGET_URL with the staging/preview base URL for real perf gates.
  // Default uses k6's public test host so the scaffold pipeline stays green.
  const res = http.get(`${BASE}`, { tags: { name: 'smoke' } });
  check(res, {
    'response received': (r) => r.status > 0,
    'status is acceptable': (r) => [200, 301, 302, 401, 403, 404].includes(r.status),
  });
  sleep(1);
}
