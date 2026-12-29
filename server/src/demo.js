export const demoName = 'Harbor Bikes Field Guide.pdf';

const pages = [
  {
    title: 'Borrowing a bike',
    text: [
      'Harbor Bikes is a fictional bicycle lending program for residents and visitors.',
      'First-time riders must show a photo ID and complete a 10-minute safety briefing.',
      'Standard bike loans last 48 hours. A rider can request one 24-hour extension before the due time.',
      'Riders under 18 must be accompanied by a parent or guardian at pickup.',
    ],
  },
  {
    title: 'Pickup and returns',
    text: [
      'Pickups take place at Pier 4 from 9:00 a.m. to 5:30 p.m., Tuesday through Sunday.',
      'Return bikes to the staffed Pier 4 desk by 6:00 p.m. on the due date.',
      'For an after-hours return, put the bike in the blue return cage and leave the key in the coded key slot.',
      'The return cage is checked daily at 8:30 a.m.',
    ],
  },
  {
    title: 'Repairs and safety',
    text: [
      'For a flat tire, stop riding and send Harbor Bikes the frame number and your location.',
      'Harbor Bikes will arrange a replacement bike within two operating hours if stock is available.',
      'Every loan includes a helmet, a U-lock, and a set of front and rear lights.',
      'Report an unsafe bicycle or damaged equipment to the Pier 4 desk before riding.',
    ],
  },
  {
    title: 'Deposits and cancellations',
    text: [
      'A refundable deposit of $25 is collected at pickup.',
      'Deposit refunds appear on the original payment method within three business days after the return is checked in.',
      'Cancel at least 12 hours before pickup to avoid a $5 late-cancellation fee.',
      'There is no charge for cancellations made by Harbor Bikes due to severe weather.',
    ],
  },
];

function wrap(text) {
  const lines = [''];
  for (const word of text.split(' ')) {
    const last = lines.length - 1;
    if (lines[last].length + word.length > 60) lines.push(word);
    else lines[last] += lines[last] ? ` ${word}` : word;
  }
  return lines;
}

function print(text, x, y, size, font = 'F1', color = '0.22 0.045 0.11') {
  const literal = text.replace(/[\\()]/g, '\\$&');
  return `BT /${font} ${size} Tf ${color} rg ${x} ${y} Td (${literal}) Tj ET\n`;
}

export function makePdf(document = pages) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${document.map((_, i) => `${5 + i * 2} 0 R`).join(' ')}] /Count ${document.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold >>',
  ];
  for (const [i, page] of document.entries()) {
    let stream = harbor();
    stream += print('H A R B O R   B I K E S   /   F I E L D   G U I D E', 110, 611, 12);
    stream += print(page.title, 46, 535, 41, 'F2');
    let y = 460;
    for (const paragraph of page.text) {
      for (const line of wrap(paragraph)) {
        stream += print(line, 48, y, 18);
        y -= 27;
      }
      y -= 17;
    }
    stream += print(String(i + 1), 301, 23, 16);
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 675] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`,
    );
    objects.push(`<< /Length ${Buffer.byteLength(stream, 'ascii')} >>\nstream\n${stream}endstream`);
  }
  let contents = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = Buffer.byteLength(contents, 'ascii');
    contents += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = Buffer.byteLength(contents, 'ascii');
  contents += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) contents += `${String(offset).padStart(10, '0')} 00000 n \n`;
  contents += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(contents, 'ascii');
}

// Small vector postcard drawn directly in the sample PDF.
function harbor() {
  let art =
    'q 1 J 1 j 0.93 0.3 0.48 RG 1 w 46 507 m 566 507 l S 264 29 m 290 29 l 321 29 m 347 29 l S\n';
  function line(...p) {
    art += p.map((v, i) => v + (i % 2 === 0 ? ' ' : i === 1 ? ' m ' : ' l ')).join('') + 'S\n';
  }
  function circle(x, y, r) {
    const d = 0.552 * r;
    art +=
      x +
      r +
      ' ' +
      y +
      ' m ' +
      [
        x + r,
        y + d,
        x + d,
        y + r,
        x,
        y + r,
        x - d,
        y + r,
        x - r,
        y + d,
        x - r,
        y,
        x - r,
        y - d,
        x - d,
        y - r,
        x,
        y - r,
        x + d,
        y - r,
        x + r,
        y - d,
        x + r,
        y,
      ]
        .map((v, i) => v.toFixed(2) + (i % 6 === 5 ? ' c ' : ' '))
        .join('') +
      'S\n';
  }
  function bike(x, y, r) {
    art += 'q ' + r + ' 0 0 ' + r + ' ' + x + ' ' + y + ' cm ' + (r > 15 ? '.038' : '.20') + ' w\n';
    for (const c of [0, 3.05]) {
      circle(c, 0, 1);
      if (r > 15) {
        circle(c, 0, 0.91);
        for (let i = 0; i < 18; i++)
          line(c, 0, c + 0.9 * Math.sin(i * 0.349), 0.9 * Math.cos(i * 0.349));
      }
    }
    line(0, 0, 1, 1.5, 1.56, 0, 0, 0);
    line(1, 1.5, 2.57, 1.5, 1.56, 0);
    line(3.05, 0, 2.35, 2.22, 2, 2.29, 1.89, 2.2);
    line(1, 1.5, 0.85, 1.92);
    line(0.55, 1.92, 1.25, 1.92);
    if (r > 15) {
      circle(1.56, 0, 0.2);
      line(1.56, 0, 1.73, 0.34, 1.98, 0.34);
      line(2.57, 2, 3.56, 2, 3.43, 1.33, 2.73, 1.33, 2.57, 2);
      for (let i = 0; i < 6; i++) line(2.7 + i * 0.14, 2, 2.78 + i * 0.12, 1.33);
      line(2.65, 1.65, 3.5, 1.65);
    }
    art += 'Q\n';
  }
  bike(60, 613, 9);
  art += '0.98 0.57 0.68 RG .65 w\n';
  line(36, 56, 573, 56);
  line(45, 128, 560, 128);
  for (let i = 0; i < 49; i++) {
    const x = 270 + ((i * 83) % 270),
      y = 65 + ((i * 31) % 59);
    line(x, y, x + 10 + (i % 16), y + 0.3);
  }
  for (const x of [338, 418]) {
    line(x, 131, x + 38, 131, x + 32, 126, x + 5, 126, x, 131);
    line(x + 19, 135, x + 19, 170, x + 4, 135, x + 19, 135);
    line(x + 22, 135, x + 22, 159, x + 34, 135, x + 22, 135);
  }
  line(452, 128, 471, 141, 487, 137, 500, 149, 518, 143, 534, 147, 563, 130);
  line(506, 148, 510, 192, 522, 192, 526, 146);
  line(506, 192, 526, 192, 526, 196, 506, 196, 506, 192);
  line(510, 196, 510, 206, 522, 206, 522, 196);
  line(507, 206, 516, 213, 525, 206, 507, 206);
  line(516, 174, 516, 179);
  for (const x of [45, 278, 361]) {
    line(x, 57, x, 109, x + 11, 109, x + 11, 57);
    line(x - 1, 105, x + 12, 105);
    if (x > 100)
      art += x + 11 + ' 100 m ' + (x + 48) + ' 74 ' + (x + 55) + ' 74 ' + (x + 83) + ' 100 c S\n';
  }
  for (const [x, y] of [
    [47, 161],
    [251, 182],
    [376, 197],
  ]) {
    art +=
      'q 1 0 0 1 ' +
      x +
      ' ' +
      y +
      ' cm 0 0 m 10 4 12 10 23 7 c 28 25 48 23 53 10 c 64 15 68 6 71 4 c 85 4 l 92 0 l 0 0 l S Q\n';
  }
  art += '0.94 0.35 0.49 RG\n';
  bike(117, 91, 34);
  return art + 'Q\n';
}
