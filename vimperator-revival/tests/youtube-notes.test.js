// youtube-notes.js 単体テスト: node tests/youtube-notes.test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const core = require('../src/youtube-notes.js');
let passed = 0;
function check(name, fn) { fn(); passed++; console.log('ok -', name); }

check('videoIdFromUrl', () => {
  assert.strictEqual(core.videoIdFromUrl('https://www.youtube.com/watch?v=-XOVIZoWjXA&t=2869'), '-XOVIZoWjXA');
  assert.strictEqual(core.videoIdFromUrl('https://youtu.be/abcDEF123_-'), 'abcDEF123_-');
  assert.strictEqual(core.videoIdFromUrl('https://example.com/'), null);
});
check('formatTime', () => {
  assert.strictEqual(core.formatTime(0), '0:00');
  assert.strictEqual(core.formatTime(541), '9:01');
  assert.strictEqual(core.formatTime(8881), '2:28:01');
});

const sample = [
  '# YouTube Timestamp Notes', '',
  '## タイトルA', '',
  '**Channel:** チャンネルA', '',
  '**Video:** [https://www.youtube.com/watch?v=AAAAAAAAAAA](https://www.youtube.com/watch?v=AAAAAAAAAAA)', '',
  '- **[1:40](https://www.youtube.com/watch?v=AAAAAAAAAAA&t=100)** - 後半メモ',
  '- **[0:10](https://www.youtube.com/watch?v=AAAAAAAAAAA&t=10)** - 前半メモ [IN]',
  '', '---', '',
  '## タイトルB', '',
  '**Video:** [https://www.youtube.com/watch?v=BBBBBBBBBBB](https://www.youtube.com/watch?v=BBBBBBBBBBB)', '',
  '- **[0:05](https://www.youtube.com/watch?v=BBBBBBBBBBB&t=5)** - ',
  ''
].join('\n');

check('parseMd 基本', () => {
  const r = core.parseMd(sample);
  assert.strictEqual(r.videoCount, 2);
  assert.strictEqual(r.noteCount, 3);
  const a = r.videos[0];
  assert.strictEqual(a.title, 'タイトルA');
  assert.strictEqual(a.channel, 'チャンネルA');
  assert.strictEqual(a.notes[1].kind, 'in');
  assert.strictEqual(a.notes[1].memo, '前半メモ');
  assert.strictEqual(r.videos[1].notes[0].memo, '');
});
check('mergeData 重複判定', () => {
  const data = core.emptyData();
  const r1 = core.mergeData(data, core.parseMd(sample));
  assert.deepStrictEqual(r1, { addedVideos: 2, addedNotes: 3, skipped: 0 });
  const r2 = core.mergeData(data, core.parseMd(sample));
  assert.deepStrictEqual(r2, { addedVideos: 0, addedNotes: 0, skipped: 3 });
  // 同一秒数・違うメモは両方残る
  const diff = sample.replace('後半メモ', '別のメモ');
  const r3 = core.mergeData(data, core.parseMd(diff));
  assert.strictEqual(r3.addedNotes, 1);
  assert.strictEqual(r3.skipped, 2);
});
check('formatMd 往復', () => {
  const data = core.emptyData();
  core.mergeData(data, core.parseMd(sample));
  const again = core.parseMd(core.formatMd(data));
  assert.strictEqual(again.videoCount, 2);
  assert.strictEqual(again.noteCount, 3);
  const a = again.videos.find(v => v.videoId === 'AAAAAAAAAAA');
  assert.strictEqual(a.notes.find(n => n.seconds === 10).kind, 'in');
});
check('formatMop', () => {
  const data = core.emptyData();
  core.mergeData(data, core.parseMd(sample));
  const mop = core.formatMopVideo(data.videos['AAAAAAAAAAA']);
  assert.strictEqual(mop, [
    'タイトルA',
    'https://www.youtube.com/watch?v=AAAAAAAAAAA',
    '0:10 IN 前半メモ',
    '1:40 後半メモ'
  ].join('\n'));
});

// 実サンプル全件（あれば）: 269本・2,615件を取りこぼしなく
const samplePath = path.join(__dirname, '..', '..', 'user', 'files',
                             'youtube-notes-2026-12-31.md');
if (fs.existsSync(samplePath)) {
  check('実サンプル全件パース', () => {
    const text = fs.readFileSync(samplePath, 'utf8');
    const r = core.parseMd(text);
    assert.strictEqual(r.videoCount, 269);
    assert.strictEqual(r.noteCount, 2615);
    const data = core.emptyData();
    const m = core.mergeData(data, r);
    assert.strictEqual(m.addedVideos, 269);
    // ファイル内重複があればその分だけ減る
    assert.strictEqual(m.addedNotes + m.skipped, 2615);
    const again = core.parseMd(core.formatMd(data));
    assert.strictEqual(again.videoCount, 269);
    assert.strictEqual(again.noteCount, m.addedNotes);
    const bytes = Buffer.byteLength(JSON.stringify(data), 'utf8');
    console.log('   保存JSONサイズ約', Math.round(bytes / 1024), 'KB /',
                'ファイル内重複', m.skipped, '件');
    assert.ok(bytes < 10 * 1024 * 1024, '10MB未満');
  });
} else {
  console.log('skip - 実サンプルなし');
}
console.log(passed + ' passed');
