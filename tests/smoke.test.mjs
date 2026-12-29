// Run from the repository root with Node.js 24. No external dependencies.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { sampleResponse, sampleSite } from '../firefox/extension/samples.js';

const course = { id: '41', folder: 'Data Structures', selected: true };
for (const [browser, subdir] of [['Chrome', 'chrome'], ['Firefox', 'firefox/extension']]) {
  const root = new URL('../' + subdir + '/', import.meta.url);
  const { category, siteRoot } = await import(new URL('common.js', root));
  const { defaultStructure, folderParts, normalizeStructure, cleanPath } =
    await import(new URL('structure.js', root));

  test(browser + ' has its entry points and only the two LMS host patterns', () => {
    const m = JSON.parse(readFileSync(new URL('manifest.json', root), 'utf8'));
    const hosts = m.host_permissions ?? m.permissions.filter(x => x.includes('://') || x === '<all_urls>');
    assert.deepEqual(hosts.toSorted(), ['https://lms.nust.edu.pk/*', 'https://www.lms.nust.edu.pk/*']);
    for (const entry of [
      ...Object.values(m.icons), m.background.page ?? m.background.service_worker,
      m.options_page ?? m.options_ui.page, (m.action ?? m.browser_action).default_popup,
      ...m.content_scripts.flatMap(s => s.js)
    ]) assert.ok(existsSync(new URL(entry, root)), entry);
    assert.equal(siteRoot('https://lms.nust.edu.pk/'), 'https://lms.nust.edu.pk/');
    assert.equal(siteRoot('https://example.invalid/'), '');
  });

  test(browser + ' sorts assignment briefs, lecture slides and lab sheets', () => {
    assert.equal(category({kind:'assign'}, 'Instructions.txt'), 'Assignments');
    assert.equal(category({}, 'Lecture 7.pdf'), "Lectures' Slides");
    assert.equal(category({}, 'Lab 1.pdf'), 'Lab Reports');
  });

  test(browser + ' respects custom keywords, priority and course-specific overrides', () => {
    const layout = defaultStructure();
    layout.base.extra.push({path:'Exam Prep/Past Papers',keywords:'midterm, final'},
                           {path:'Other exams', keywords:'midterm'});
    const active = normalizeStructure(layout, [course]);
    assert.deepEqual(folderParts(active, course, 'Other', {name:'Midterm 2025.pdf'}),
      ['Data Structures', 'Exam Prep', 'Past Papers']);
    assert.deepEqual(folderParts(active, course, 'Books', {name:'Handbook.pdf'}),
      ['Data Structures', 'Books']);
    active.overrides[course.id] = {...defaultStructure().base, order:'flat'};
    assert.deepEqual(folderParts(active, course, 'Books'), ['Data Structures']);
  });

  test(browser + ' rejects paths outside the chosen folder and conflicting destinations', () => {
    for (const name of ['../Notes', 'Slides/../Notes', '/root', 'A//B']) {
      assert.throws(() => cleanPath(name));
    }
    assert.throws(() => normalizeStructure(defaultStructure(), [course, {...course, id:'42'}]));
  });
}

test('Firefox demo contains two courses and simulates a new upload and timeout', async () => {
  const page = async (path, state = {}) => (await sampleResponse(sampleSite + path, state)).text();
  const dashboard = await page('my/');
  assert.match(dashboard, /Data Structures/);
  assert.match(dashboard, /Digital Logic/);
  const coursePath = 'course/view.php?id=41';
  assert.doesNotMatch(await page(coursePath), /Stack practice/);
  assert.match(await page(coursePath, {addedTo:'41'}), /Stack practice/);
  assert.match(await page('my/', {expired:true}), /notloggedin/);
  await assert.rejects(sampleResponse('https://example.invalid/', {}));
});
