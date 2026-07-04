/**
 * Server-side operator script — drives the platform through its REAL code paths (the same the admin
 * server actions use), writing to the shared /data volume that the running containers read
 * (mtime-aware file repos). Run inside the `inbound` image which carries the full repo + deps:
 *
 *   docker run --rm --network email-platform_default \
 *     -v email-platform_appdata:/data -v /opt/email-platform/deploy/ops.mts:/repo/ops.mts \
 *     -e IDENTITY_STORE_DIR=/data -e DOMAIN_STORE_PATH=/data/domains.json \
 *     -e MAIL_PLATFORM_DOMAIN=threadmail.space -e MAIL_MX=mail.threadmail.space:10 \
 *     -e MAIL_SPF_MECHANISM=ip4:187.127.189.84 -e MAIL_DKIM_SELECTOR=grovia \
 *     -e MAIL_DMARC_POLICY=quarantine -e MAIL_DMARC_RUA=dmarc@threadmail.space \
 *     email-platform-inbound:latest pnpm exec tsx /repo/ops.mts <cmd> [args...]
 *
 * Commands:
 *   list
 *   genesis      <email> <password> <displayName> <recoveryContact>
 *   add-domain   <domain>
 *   records      <domain>
 *   check-domain <domain>
 *   create-user  <email> <password> <displayName>
 *   set-password <email> <password>
 *   set-email    <oldEmail> <newEmail> [password]
 */
import { promises as fs } from 'node:fs';
import {
  createIdentityDirectory,
  NodeDnsVerifier,
  NodeDkimKeyGenerator,
  readMailDnsConfig,
  FileUserRepository,
  FileOrgUnitRepository,
  FileDomainRepository,
} from '@email-platform/identity-directory';
import { FileCredentialStore } from '@email-platform/authn';

const dir = process.env.IDENTITY_STORE_DIR;
const domainStore = process.env.DOMAIN_STORE_PATH;
if (!dir || !domainStore) {
  console.error('FATAL: set IDENTITY_STORE_DIR and DOMAIN_STORE_PATH');
  process.exit(1);
}

// Named so `set-email` can save a renamed record straight through the repository (the IdentityService
// intentionally exposes no "rename user" method — this is an operator-only maintenance path).
const usersRepo = new FileUserRepository(`${dir}/users.json`);
const id = createIdentityDirectory({
  dns: new NodeDnsVerifier(),
  dkim: new NodeDkimKeyGenerator(),
  mailDns: readMailDnsConfig(),
  domains: new FileDomainRepository(domainStore),
  users: usersRepo,
  orgUnits: new FileOrgUnitRepository(`${dir}/org-units.json`),
});
const svc = id.service;
const credentialsPath = `${dir}/credentials.json`;
const creds = new FileCredentialStore(credentialsPath);

/**
 * Drop a single email key from credentials.json (the FileCredentialStore has no remove()). Atomic
 * temp+rename at 0600, mirroring the store's own write discipline. No-op if the file/key is absent.
 */
async function removeCredential(email: string): Promise<void> {
  let obj: Record<string, string>;
  try {
    obj = JSON.parse(await fs.readFile(credentialsPath, 'utf8')) as Record<string, string>;
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return;
    throw err;
  }
  if (!(email.toLowerCase() in obj)) return;
  delete obj[email.toLowerCase()];
  const tmp = `${credentialsPath}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(obj, null, 2), { mode: 0o600 });
  await fs.rename(tmp, credentialsPath);
}

async function superAdminActor(): Promise<{ userId: string; roles: string[] }> {
  const users = await svc.listUsers();
  const admin = users.find((u) => u.roles.includes('super_admin'));
  if (!admin) throw new Error('No super-admin yet — complete genesis first.');
  return { userId: admin.id, roles: admin.roles };
}

function printRecords(records: Array<Record<string, unknown>>): void {
  console.log('---RECORDS-TABLE---');
  for (const r of records) {
    const pri = r.priority !== undefined ? ` (priority ${r.priority})` : '';
    console.log(
      `${String(r.kind).toUpperCase().padEnd(13)} ${String(r.type).padEnd(4)} host=${r.fqdn}${pri}`,
    );
    console.log(`   value: ${r.value}`);
  }
  console.log('---RECORDS-JSON---');
  console.log(JSON.stringify(records, null, 2));
}

async function main(): Promise<void> {
  const [cmd, ...rest] = process.argv.slice(2);
  switch (cmd) {
    case 'list': {
      const users = await svc.listUsers();
      console.log(
        'USERS:',
        users.map((u) => `${u.email}[${u.roles.join(',')}:${u.status}]`).join('  ') || '(none)',
      );
      const actor = users.length ? { userId: users[0].id, roles: users[0].roles } : null;
      if (actor && users.some((u) => u.roles.includes('super_admin'))) {
        const doms = await svc.listDomains((await superAdminActor()) as never);
        console.log('DOMAINS:', doms.map((d) => `${d.domain}[${d.status}]`).join('  ') || '(none)');
      }
      break;
    }
    case 'genesis': {
      const [email, password, displayName, recovery] = rest;
      if (!email || !password)
        throw new Error('usage: genesis <email> <password> <displayName> <recovery>');
      if (await svc.genesisCompleted()) {
        console.log('GENESIS_ALREADY_DONE');
        break;
      }
      const admin = await svc.bootstrapGenesis({
        email,
        displayName: displayName || 'Platform Admin',
        phishingResistant2sv: false,
        recoveryContact: recovery || email,
      });
      await creds.setPassword(admin.email, password);
      console.log('GENESIS_OK', admin.email, admin.id);
      break;
    }
    case 'add-domain': {
      const [domain] = rest;
      const actor = await superAdminActor();
      const reg = await svc.startDomainVerification(actor as never, domain);
      console.log('DOMAIN_OK', reg.domain, 'status=' + reg.status, 'token=' + reg.token);
      printRecords((await svc.dnsRecords(actor as never, domain)) as never);
      break;
    }
    case 'records': {
      const [domain] = rest;
      const actor = await superAdminActor();
      printRecords((await svc.dnsRecords(actor as never, domain)) as never);
      break;
    }
    case 'check-domain': {
      const [domain] = rest;
      const actor = await superAdminActor();
      const res = await svc.checkDnsRecords(actor as never, domain);
      console.log('ALL_VERIFIED', res.allVerified);
      for (const r of res.records) {
        console.log(
          `${String(r.status).padEnd(15)} ${String(r.type).padEnd(4)} ${r.fqdn} = ${r.value}`,
        );
      }
      break;
    }
    case 'create-user': {
      const [email, password, displayName] = rest;
      if (!email || !password)
        throw new Error('usage: create-user <email> <password> <displayName>');
      const actor = await superAdminActor();
      const u = await svc.createUser(actor as never, {
        email,
        displayName: displayName || email,
        roles: ['user'],
      });
      await creds.setPassword(u.email, password);
      console.log('USER_OK', u.email, u.id);
      break;
    }
    case 'set-password': {
      const [email, password] = rest;
      if (!email || !password) throw new Error('usage: set-password <email> <password>');
      const users = await svc.listUsers();
      const user = users.find((u) => u.email.toLowerCase() === email.toLowerCase());
      if (!user) throw new Error(`No user ${email}`);
      await creds.setPassword(user.email, password);
      // Prove the credential round-trips through the same verify path the login form uses.
      const ok = await creds.verify(user.email, password);
      console.log(ok ? 'PASSWORD_SET_AND_VERIFIED' : 'PASSWORD_SET_BUT_VERIFY_FAILED', user.email);
      break;
    }
    case 'set-email': {
      // Rename an account's login email in place (same user id → one record, no duplicate), migrate
      // its credential to the new address, and scrub the old one. Used to move the super-admin login.
      const [oldEmail, newEmail, password] = rest;
      if (!oldEmail || !newEmail)
        throw new Error('usage: set-email <oldEmail> <newEmail> [password]');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(newEmail))
        throw new Error(`Malformed email: ${newEmail}`);
      const users = await svc.listUsers();
      const user = users.find((u) => u.email.toLowerCase() === oldEmail.toLowerCase());
      if (!user) throw new Error(`No user ${oldEmail}`);
      const clash = users.find(
        (u) => u.email.toLowerCase() === newEmail.toLowerCase() && u.id !== user.id,
      );
      if (clash) throw new Error(`${newEmail} already belongs to another account`);

      // 1) Put a working credential on the NEW address FIRST, so a mid-way failure can never lock the
      //    account out — the OLD login keeps working until the record flips in step 2. With a password,
      //    set it fresh; otherwise carry the existing hash across so the same password keeps working.
      if (password) {
        await creds.setPassword(newEmail, password);
      } else {
        const raw = JSON.parse(await fs.readFile(credentialsPath, 'utf8')) as Record<
          string,
          string
        >;
        const oldHash = raw[oldEmail.toLowerCase()];
        if (!oldHash) throw new Error(`No credential for ${oldEmail}; pass a password to set one`);
        raw[newEmail.toLowerCase()] = oldHash;
        const tmp = `${credentialsPath}.tmp`;
        await fs.writeFile(tmp, JSON.stringify(raw, null, 2), { mode: 0o600 });
        await fs.rename(tmp, credentialsPath);
      }
      // 2) Flip the record's email (keyed by id → one record, no duplicate). Login requires a matching
      //    active user, so this is the instant the new address starts working and the old one stops.
      await usersRepo.save({ ...user, email: newEmail });

      // 3) Scrub the stale credential so only the new address authenticates.
      if (oldEmail.toLowerCase() !== newEmail.toLowerCase()) await removeCredential(oldEmail);

      // 4) Verify end-to-end from a fresh store (pure disk read), mirroring the login path.
      const fresh = new FileCredentialStore(credentialsPath);
      const after = await svc.listUsers();
      const renamedGone = !after.some((u) => u.email.toLowerCase() === oldEmail.toLowerCase());
      const renamedPresent = after.some(
        (u) => u.email.toLowerCase() === newEmail.toLowerCase() && u.id === user.id,
      );
      const oldCredGone = !(await fresh.has(oldEmail));
      const newLoginOk = password
        ? await fresh.verify(newEmail, password)
        : await fresh.has(newEmail);
      console.log('EMAIL_RENAMED', oldEmail, '->', newEmail, 'id=' + user.id);
      console.log('  record_moved:', renamedGone && renamedPresent);
      console.log('  old_cred_removed:', oldCredGone);
      console.log('  new_login_ok:', newLoginOk);
      if (!(renamedGone && renamedPresent && oldCredGone && newLoginOk)) {
        throw new Error(
          'set-email post-conditions failed — inspect the store before relying on login',
        );
      }
      break;
    }
    default:
      console.error('unknown command:', cmd);
      process.exit(1);
  }
}

main().catch((e) => {
  console.error('OPS_ERROR:', e instanceof Error ? e.message : e);
  process.exit(1);
});
