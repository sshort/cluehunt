import { describe, expect, it } from 'vitest';
import { isPublicAddress } from './webPicture';

describe('web picture addresses', () => {
  it('allows public addresses only', () => {
    for (const ip of ['8.8.8.8', '151.101.1.69', '2606:4700::6810:84e5']) expect([ip, isPublicAddress(ip)]).toEqual([ip, true]);
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1', 'nonsense']) expect([ip, isPublicAddress(ip)]).toEqual([ip, false]);
  });
});
