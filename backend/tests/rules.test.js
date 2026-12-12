const {integer,date}=require('../src/rules');
test.each([0,-1,1.5,'2',null,Infinity])('rejects invalid ticket quantity %p',v=>expect(()=>integer(v)).toThrow());
test('accepts valid quantity',()=>expect(integer(2)).toBe(2));
test('rejects invalid date',()=>expect(()=>date('invalid')).toThrow());
