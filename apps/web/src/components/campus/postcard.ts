import { LANDMARKS, type LandmarkId } from '@/lib/campus-scene';

export async function downloadPostcard(
  week: string,
  stops: LandmarkId[],
  nickname: string,
) {
  const art = await Promise.all(
    [...stops, 'plaza'].map(async (id) => {
      const image = new Image();
      image.src = '/campus/v2/' + id + '.webp';
      await image.decode();
      return { image, title: LANDMARKS.find((l) => l.id === id)!.title };
    }),
  );
  const canvas = document.createElement('canvas');
  canvas.width = 1440;
  canvas.height = 900;
  const pen = canvas.getContext('2d');
  if (!pen) throw new Error('无法生成图片');
  pen.fillStyle = '#faf6e8';
  pen.fillRect(0, 0, 1440, 900);
  for (let i = 0; i < 36; i++) {
    pen.fillStyle = i % 2 ? '#a94034' : '#26524c';
    pen.fillRect(i * 40, 0, 28, 10);
    pen.fillRect(i * 40, 890, 28, 10);
  }
  pen.fillStyle = '#275448';
  pen.font = '700 24px sans-serif';
  pen.fillText('B U P T 3 D A O   /   P O S T   C A M P U S', 88, 95);
  pen.font = 'bold 76px "Songti SC", serif';
  pen.fillText('邮园漫游纪念', 82, 205);
  pen.textAlign = 'right';
  pen.font = '30px monospace';
  pen.fillText(week.replaceAll('-', '.') + '   /   03 OF 03', 1350, 194);
  art.forEach(({ image, title }, i) => {
    const x = 85 + i * 435;
    pen.fillStyle = ['#dce7d2', '#e2e4ed', '#f1dcc3'][i];
    pen.fillRect(x, 278, 395, 406);
    pen.fillStyle = '#faf6e8';
    for (let n = 0; n <= 20; n++) {
      for (const s of [0, 1]) {
        pen.beginPath();
        pen.arc(x + 395 * s, 278 + n * 20.3, 6, 0, 2 * Math.PI);
        pen.fill();
        pen.beginPath();
        pen.arc(x + 19.75 * n, 278 + 406 * s, 6, 0, 2 * Math.PI);
        pen.fill();
      }
    }
    const scale = Math.min(350 / image.width, 280 / image.height);
    const w = image.width * scale;
    const h = image.height * scale;
    pen.drawImage(image, x + (395 - w) / 2, 448 - h / 2, w, h);
    pen.fillStyle = '#23483f';
    pen.textAlign = 'center';
    pen.font = 'bold 28px "Songti SC", serif';
    pen.fillText('0' + (i + 1) + '   ' + title, x + 197, 636);
  });
  pen.save();
  pen.translate(1210, 756);
  pen.scale(0.84, 0.84);
  pen.rotate(-0.22);
  pen.strokeStyle = pen.fillStyle = '#a43e32';
  pen.lineWidth = 4;
  for (const r of [106, 117]) {
    pen.beginPath();
    pen.arc(0, 0, r, 0, 2 * Math.PI);
    pen.stroke();
  }
  pen.font = 'bold 35px serif';
  pen.fillText('本周集齐', 0, 12);
  pen.font = 'bold 20px monospace';
  pen.fillText('POST CAMPUS', 0, -46);
  pen.fillText(week.replaceAll('-', '.'), 0, 63);
  pen.restore();
  pen.textAlign = 'left';
  pen.font = 'bold 34px serif';
  pen.fillText('寄给  ' + (nickname.trim() || '邮园共建者'), 88, 795, 900);
  pen.fillStyle = '#557168';
  pen.font = '22px sans-serif';
  pen.fillText('从西土城到沙河，留一枚属于这周的邮戳。', 88, 842);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/png'),
  );
  if (!blob) throw new Error('无法生成图片');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = '邮园漫游-' + week + '.png';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
}
