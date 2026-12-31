import { deflateRawSync } from 'node:zlib';
import { extractDocxText } from './text-extraction.js';

function wordFile(xml: string, deflate: boolean) {
  const name = Buffer.from('word/document.xml');
  const data = deflate ? deflateRawSync(Buffer.from(xml)) : Buffer.from(xml);
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50);
  header.writeUInt16LE(deflate ? 8 : 0, 8);
  header.writeUInt32LE(data.length, 18);
  header.writeUInt16LE(name.length, 26);
  return Buffer.concat([header, name, data]);
}
it.each([true, false])(
  'reads Word runs, preserves layout and decodes entities once (compressed=%s)',
  (compressed) => {
    const xml =
      '<w:p><w:r><w:t xml:space="preserve">A &amp; B </w:t><w:t>&amp;lt;</w:t><w:tab/><w:t>12</w:t></w:r></w:p>' +
      '<w:p><w:instrText>ignored</w:instrText><w:t>&lt;report&gt;</w:t><w:br/><w:t>Done</w:t></w:p>';
    expect(extractDocxText(wordFile(xml, compressed))).toBe('A & B &lt;\t12\n<report>\nDone');
  },
);
it('ignores metadata, unknown elements and incomplete text runs', () => {
  expect(extractDocxText(wordFile('<w:other>hidden</w:other><w:t>unfinished', false))).toBe('');
});
