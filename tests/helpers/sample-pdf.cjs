// テスト用 PDF 1.4 バイナリ生成ヘルパー（単体・Web E2E・VS Code 実機テスト共通）
// 外部ファイルやバイナリフィクスチャを git に置かず、仕様どおりの xref オフセット付き 2 ページ PDF を生成する。
'use strict';

/**
 * Page 1: 見出し(22pt) + 本文段落(11pt) + 箇条書きリスト2行(11pt) + 埋め込み RGB ラスタ画像(16x12)
 * Page 2: 見出し(16pt) + 純粋ベクター図形(塗り矩形 + 対角線)
 */
function createSamplePdfBuffer() {
  // 16x12 RGB 24bit の鮮やかなグラデーション画像（ASCIIHexDecode で安全に埋め込み）
  const imgW = 16;
  const imgH = 12;
  const hexPixels = [];
  for (let y = 0; y < imgH; y += 1) {
    for (let x = 0; x < imgW; x += 1) {
      const r = Math.round((x / (imgW - 1)) * 220 + 20);
      const g = Math.round((y / (imgH - 1)) * 180 + 40);
      const b = 210;
      hexPixels.push(
        r.toString(16).padStart(2, '0') +
          g.toString(16).padStart(2, '0') +
          b.toString(16).padStart(2, '0')
      );
    }
  }
  const imgStreamData = `${hexPixels.join('')}>`;

  const page1Content = [
    'BT /F1 22 Tf 72 760 Td (Chapter 1 Overview) Tj ET',
    'BT /F1 11 Tf 72 718 Td (Reliable embedded text paragraph extracted without OCR.) Tj ET',
    'BT /F1 11 Tf 72 686 Td (- First reliable list item) Tj ET',
    'BT /F1 11 Tf 72 668 Td (- Second reliable list item) Tj ET',
    'q 180 0 0 110 72 480 cm /Im1 Do Q'
  ].join('\n');

  const page2Content = [
    'BT /F1 16 Tf 72 760 Td (Section 2 Architecture Diagram) Tj ET',
    'q',
    '0.88 0.94 1.00 rg',
    '0.15 0.39 0.92 RG',
    '2 w',
    '90 520 240 130 re B',
    '110 585 m 310 585 l S',
    'Q'
  ].join('\n');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R 6 0 R] /Count 2 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> /XObject << /Im1 5 0 R >> >> /Contents 7 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n',
    `5 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /ASCIIHexDecode /Length ${Buffer.byteLength(imgStreamData, 'ascii')} >>\nstream\n${imgStreamData}\nendstream\nendobj\n`,
    '6 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 8 0 R >>\nendobj\n',
    `7 0 obj\n<< /Length ${Buffer.byteLength(page1Content, 'ascii')} >>\nstream\n${page1Content}\nendstream\nendobj\n`,
    `8 0 obj\n<< /Length ${Buffer.byteLength(page2Content, 'ascii')} >>\nstream\n${page2Content}\nendstream\nendobj\n`
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'ascii'));
    pdf += obj;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'ascii');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'ascii');
}

module.exports = { createSamplePdfBuffer };
