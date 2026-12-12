const assert = require('node:assert/strict');
const test = require('node:test');
const requireAdmin = require('../middleware/requireAdmin');

test('admin API permissions are mapped by operation', () => {
  const cases = [
    [{baseUrl:'/api',path:'/admin/cars',method:'GET'},'cars.view'],
    [{baseUrl:'/api',path:'/admin/cars',method:'POST'},'cars.create'],
    [{baseUrl:'/api',path:'/admin/cars/123',method:'DELETE'},'cars.delete'],
    [{baseUrl:'/api',path:'/admin/bookings/123/payments',method:'POST'},'payments.manage'],
    [{baseUrl:'/api/admin/access',path:'/roles',method:'GET'},'access.manage'],
    [{baseUrl:'/api/agents',path:'/admin',method:'GET'},'agents.view'],
    [{baseUrl:'/api/agents',path:'/admin/commissions',method:'GET'},'agents.manage'],
    [{baseUrl:'/api/drivers',path:'/admin',method:'GET'},'drivers.view'],
    [{baseUrl:'/api/drivers',path:'/admin/123',method:'PATCH'},'drivers.manage']
  ];
  for (const [req, expected] of cases) assert.equal(requireAdmin.requiredPermission(req), expected);
});
