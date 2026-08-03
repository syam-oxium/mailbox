import type { WorkService } from '@email-platform/tasks';

/**
 * DEMO-only seed for the work-management module (SYS-TSK-002): two projects with labels, an
 * active cycle, modules and a spread of items across states so every Tasks view (board, list,
 * cycles, modules, item detail) opens populated. Idempotent — skipped when any project exists.
 */
export async function seedDemoWork(work: WorkService, owner: string): Promise<void> {
  if ((await work.listProjects({ includeArchived: true })).length > 0) return;

  const iso = (dayOffset: number): string => {
    const d = new Date();
    d.setDate(d.getDate() + dayOffset);
    return d.toISOString().slice(0, 10);
  };
  const sam = 'sam@acme.com';
  const ada = 'ada@partner.com';

  const web = await work.createProject(owner, {
    name: 'Website Revamp',
    identifier: 'WEB',
    description: 'Marketing site redesign: new landing, pricing and checkout.',
    icon: '🌐',
    color: '#3b82f6',
    leadId: owner,
    memberIds: [owner, sam, ada],
  });
  const states = await work.listStates(web.id);
  const byGroup = (group: string) => states.find((s) => s.group === group)!;
  const backlog = byGroup('backlog');
  const todo = byGroup('unstarted');
  const started = byGroup('started');
  const done = byGroup('completed');

  const bug = await work.createLabel(web.id, { name: 'Bug', color: '#ef4444' });
  const feature = await work.createLabel(web.id, { name: 'Feature', color: '#3b82f6' });
  const design = await work.createLabel(web.id, { name: 'Design', color: '#8b5cf6' });
  await work.createLabel(web.id, { name: 'Docs', color: '#10b981' });

  const sprint = await work.createCycle(owner, web.id, {
    name: 'Sprint 1',
    description: 'Land the new home page and fix launch blockers.',
    startDate: iso(-7),
    endDate: iso(7),
  });
  await work.createCycle(owner, web.id, {
    name: 'Sprint 2',
    description: 'Pricing page + checkout polish.',
    startDate: iso(8),
    endDate: iso(21),
  });
  const marketing = await work.createModule(owner, web.id, {
    name: 'Marketing site',
    description: 'Landing, pricing and blog surfaces.',
    status: 'in_progress',
    leadId: owner,
    startDate: iso(-14),
    endDate: iso(14),
  });
  const checkout = await work.createModule(owner, web.id, {
    name: 'Checkout',
    description: 'Payment flow and receipts.',
    status: 'planned',
    leadId: sam,
  });

  const hero = await work.createItem(owner, web.id, {
    title: 'Design new hero section',
    description:
      'Replace the current hero with the v2 concept: bolder headline, product screenshot, social proof strip.',
    stateId: started.id,
    priority: 'high',
    assigneeIds: [ada],
    labelIds: [design.id],
    cycleId: sprint.id,
    moduleIds: [marketing.id],
    startDate: iso(-3),
    dueDate: iso(2),
    estimate: 3,
  });
  await work.createItem(owner, web.id, {
    title: 'Write hero copy variants',
    stateId: todo.id,
    priority: 'medium',
    assigneeIds: [owner],
    labelIds: [design.id],
    cycleId: sprint.id,
    moduleIds: [marketing.id],
    parentId: hero.id,
    dueDate: iso(1),
  });
  await work.createItem(owner, web.id, {
    title: 'Ship responsive nav',
    description: 'Hamburger under 768px, keyboard accessible, focus trapped.',
    stateId: done.id,
    priority: 'high',
    assigneeIds: [sam],
    labelIds: [feature.id],
    cycleId: sprint.id,
    moduleIds: [marketing.id],
    estimate: 2,
  });
  const flash = await work.createItem(sam, web.id, {
    title: 'Fix pricing table flash of unstyled content',
    stateId: started.id,
    priority: 'urgent',
    assigneeIds: [owner, sam],
    labelIds: [bug.id],
    cycleId: sprint.id,
    moduleIds: [marketing.id],
    dueDate: iso(-1),
  });
  const audit = await work.createItem(owner, web.id, {
    title: 'Performance audit on landing page',
    stateId: todo.id,
    priority: 'medium',
    assigneeIds: [sam],
    labelIds: [feature.id],
    cycleId: sprint.id,
    dueDate: iso(4),
    estimate: 2,
  });
  await work.addRelation(owner, audit.id, 'blocked_by', flash.id);
  await work.createItem(owner, web.id, {
    title: 'Integrate payment provider',
    description: 'Evaluate Stripe vs Razorpay for INR settlement; spike then decide.',
    stateId: backlog.id,
    priority: 'high',
    labelIds: [feature.id],
    moduleIds: [checkout.id],
    estimate: 5,
  });
  await work.createItem(owner, web.id, {
    title: 'Receipt emails',
    stateId: backlog.id,
    priority: 'low',
    labelIds: [feature.id],
    moduleIds: [checkout.id],
  });
  await work.createItem(ada, web.id, {
    title: 'Blog article template',
    stateId: todo.id,
    priority: 'none',
    assigneeIds: [ada],
    labelIds: [design.id],
    moduleIds: [marketing.id],
  });
  await work.addLink(owner, hero.id, {
    url: 'https://www.figma.com/design/hero-v2',
    title: 'Hero v2 mocks',
  });
  await work.addComment(ada, hero.id, 'First draft of the hero is in Figma — feedback welcome.');
  await work.addComment(owner, hero.id, 'Love the direction. Can we try a darker variant too?');
  await work.addComment(sam, flash.id, 'Repro: hard refresh on /pricing with cache disabled.');

  const mob = await work.createProject(owner, {
    name: 'Mobile App',
    identifier: 'MOB',
    description: 'iOS/Android companion app.',
    icon: '📱',
    color: '#8b5cf6',
    leadId: sam,
    memberIds: [owner, sam],
  });
  const mobStates = await work.listStates(mob.id);
  const mobTodo = mobStates.find((s) => s.group === 'unstarted')!;
  const mobStarted = mobStates.find((s) => s.group === 'started')!;
  await work.createItem(sam, mob.id, {
    title: 'Push notification opt-in flow',
    stateId: mobStarted.id,
    priority: 'high',
    assigneeIds: [owner],
    dueDate: iso(6),
  });
  await work.createItem(owner, mob.id, {
    title: 'Offline inbox cache',
    stateId: mobTodo.id,
    priority: 'medium',
    assigneeIds: [sam],
  });
}
