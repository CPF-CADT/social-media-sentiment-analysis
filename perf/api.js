import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  vus: 5, duration: '30s',
  thresholds: { http_req_duration: ['p(95)<300'], checks: ['rate==1'] }
};

export default function () {
  if (!__ENV.TEST_TOKEN || !__ENV.TEST_VIDEO) throw new Error('Use an isolated test account and a completed fixture');
  for (const suffix of ['', '/' + __ENV.TEST_VIDEO, '/' + __ENV.TEST_VIDEO + '/comments']) {
    const response = http.get('http://127.0.0.1:8000/api/v1/videos' + suffix, {
      headers: { Authorization: 'Bearer ' + __ENV.TEST_TOKEN }
    });
    check(response, { ok: r => r.status === 200 });
  }
  sleep(1);
}
