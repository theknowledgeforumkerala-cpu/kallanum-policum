import type { CompletedMatchRecord } from '@/features/localRecords/localDb';
import { ACHIEVEMENT_DEFINITIONS } from '@/features/localRecords/matchProcessor';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export async function renderResultsCardBlob(match: CompletedMatchRecord): Promise<Blob> {
  const width = 720;
  const height = 1280;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  // 1. Cream stationery background
  ctx.fillStyle = '#FAF5E8';
  ctx.fillRect(0, 0, width, height);

  // Subtle horizontal notebook lines
  ctx.strokeStyle = 'rgba(31, 45, 61, 0.06)';
  ctx.lineWidth = 1;
  for (let y = 80; y < height - 40; y += 36) {
    ctx.beginPath();
    ctx.moveTo(40, y);
    ctx.lineTo(width - 40, y);
    ctx.stroke();
  }

  // Outer & inner vintage frame
  ctx.strokeStyle = '#C9972C';
  ctx.lineWidth = 4;
  drawRoundedRect(ctx, 24, 24, width - 48, height - 48, 28);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(31, 45, 61, 0.2)';
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, 36, 36, width - 72, height - 72, 22);
  ctx.stroke();

  // 2. Branding Header
  ctx.textAlign = 'center';
  ctx.fillStyle = '#B84A39';
  ctx.font = 'bold 16px system-ui, -apple-system, sans-serif';
  ctx.fillText('THE NOSTALGIA PARTY GAME', width / 2, 92);

  ctx.fillStyle = '#1F2D3D';
  ctx.font = 'bold 46px Georgia, serif';
  ctx.fillText('Kallanum Policum', width / 2, 146);

  const dateStr = new Date(match.completedAt).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  ctx.fillStyle = '#2F6F73';
  ctx.font = '600 18px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${match.roomName}  •  ${dateStr}`, width / 2, 184);

  // 3. Winner Banner
  drawRoundedRect(ctx, 56, 218, width - 112, 148, 22);
  ctx.fillStyle = '#FFFDF7';
  ctx.fill();
  ctx.strokeStyle = '#C9972C';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = '#C9972C';
  ctx.font = 'bold 15px system-ui, -apple-system, sans-serif';
  ctx.fillText('MATCH WINNER', width / 2, 256);

  ctx.fillStyle = '#1F2D3D';
  ctx.font = 'bold 38px Georgia, serif';
  const winnerLine = match.winnerNames.join(' & ') || 'Champion';
  ctx.fillText(winnerLine.slice(0, 26), width / 2, 308);

  const topScore = match.standings[0]?.totalPoints ?? 0;
  ctx.fillStyle = '#B84A39';
  ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${topScore} Points`, width / 2, 344);

  // 4. Final Standings
  ctx.textAlign = 'left';
  ctx.fillStyle = '#1F2D3D';
  ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
  ctx.fillText('FINAL STANDINGS', 60, 420);

  const visibleStandings = match.standings.slice(0, 10);
  let rowY = 444;
  for (const entry of visibleStandings) {
    drawRoundedRect(ctx, 56, rowY, width - 112, 52, 14);
    ctx.fillStyle = entry.isWinner ? 'rgba(201, 151, 44, 0.16)' : '#FFFDF7';
    ctx.fill();
    ctx.strokeStyle = entry.isWinner ? '#C9972C' : 'rgba(31, 45, 61, 0.12)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = entry.isWinner ? '#B84A39' : '#2F6F73';
    ctx.font = 'bold 18px system-ui, -apple-system, sans-serif';
    ctx.fillText(`#${entry.rank}`, 76, rowY + 32);

    ctx.fillStyle = '#1F2D3D';
    ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
    const label = entry.isRemoved ? `${entry.displayName} (Left)` : entry.displayName;
    ctx.fillText(label.slice(0, 22), 132, rowY + 32);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#1F2D3D';
    ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${entry.totalPoints} pts`, width - 76, rowY + 32);

    rowY += 62;
  }

  // 5. Earned Titles & Achievements
  const footerStartY = Math.max(rowY + 24, 1060);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#2F6F73';
  ctx.font = 'bold 15px system-ui, -apple-system, sans-serif';
  ctx.fillText('TITLES & BADGES EARNED', 60, footerStartY);

  const achNames = match.unlockedAchievementIds
    .map((id) => ACHIEVEMENT_DEFINITIONS.find((d) => d.id === id)?.name)
    .filter(Boolean) as string[];
  const combinedBadges = [...match.earnedTitles, ...achNames].slice(0, 4);

  ctx.fillStyle = '#1F2D3D';
  ctx.font = 'bold 20px Georgia, serif';
  ctx.fillText(
    combinedBadges.length > 0 ? combinedBadges.join('  •  ') : 'Table Regular',
    60,
    footerStartY + 34
  );

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#7A828C';
  ctx.font = '500 14px system-ui, -apple-system, sans-serif';
  ctx.fillText('Played on Kallanum Policum • Local Match Summary', width / 2, height - 56);

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to generate PNG results card'));
    }, 'image/png');
  });
}

export async function shareOrDownloadResultsCard(
  match: CompletedMatchRecord
): Promise<'shared' | 'downloaded'> {
  const blob = await renderResultsCardBlob(match);
  const fileName = `kallanum-policum-${match.roomCode}-${match.matchId.slice(0, 6)}.png`;
  const file = new File([blob], fileName, { type: 'image/png' });

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        title: 'Kallanum Policum Match Results',
        text: `${match.winnerNames.join(' & ')} won in ${match.roomName}!`,
        files: [file],
      });
      return 'shared';
    } catch {
      // Fall back to download if user cancels or share fails
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return 'downloaded';
}
