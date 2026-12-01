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
    if (lines[last].length + word.length > 73) lines.push(word);
    else lines[last] += lines[last] ? ` ${word}` : word;
  }
  return lines;
}

function print(text, x, y, size, font = 'F1', color = '0.10 0.16 0.14') {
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
    let stream = '0.95 0.96 0.93 rg 0 550 612 242 re f\n0.22 0.37 0.30 RG 52 560 m 560 560 l S\n';
    stream += print('HARBOR BIKES  /  FIELD GUIDE', 52, 735, 11);
    stream += print(page.title, 52, 628, 34, 'F2');
    let y = 506;
    for (const paragraph of page.text) {
      for (const line of wrap(paragraph)) {
        stream += print(line, 52, y, 13);
        y -= 20;
      }
      y -= 20;
    }
    stream += print('Fictional demonstration document', 52, 52, 9);
    stream += print(String(i + 1), 545, 52, 10);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`);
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
