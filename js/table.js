/* ============================================================
   Pinball Brasil — geometria e desenho estático da mesa
   Canvas lógico: 440 x 800
   Campo de jogo: x 12..384 (centro 198) + canal de lançamento 384..428
   ============================================================ */
window.PinballTable = (function () {
  'use strict';

  const W = 440;
  const H = 800;
  const R = 9;        // raio da bola
  const WALL_R = 4;   // meia espessura das paredes

  // Arco superior: circunferência de centro (220, 230) e raio 208
  // vai de (12, 230) até (428, 230), passando pelo topo (220, 22).
  const ARC = { cx: 220, cy: 230, r: 208 };

  function arcPoints(n) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const a = Math.PI + (Math.PI * i) / n;
      pts.push({ x: ARC.cx + Math.cos(a) * ARC.r, y: ARC.cy + Math.sin(a) * ARC.r });
    }
    return pts;
  }

  const arcPts = arcPoints(48);

  // ------------------------- paredes -------------------------
  // A parede lateral desce e termina sobre a linha de repouso do flipper
  // (inlane): assim a bola rola da parede direto para a raquete em vez de
  // escorregar para o dreno.
  const wallPolys = [
    { pts: arcPts, r: WALL_R, kind: 'arc' },                                                  // arco do topo
    { pts: [{ x: 12, y: 230 }, { x: 12, y: 650 }, { x: 96, y: 700 }], r: WALL_R },             // lateral esq + inlane até o pivô
    { pts: [{ x: 384, y: 250 }, { x: 384, y: 796 }], r: WALL_R },                             // divisória do canal
    { pts: [{ x: 384, y: 796 }, { x: 428, y: 796 }], r: WALL_R },                             // fundo do canal
    { pts: [{ x: 428, y: 230 }, { x: 428, y: 796 }], r: WALL_R },                             // lateral direita
    { pts: [{ x: 384, y: 650 }, { x: 300, y: 700 }], r: WALL_R }                              // inlane direita até o pivô
  ];

  const segments = [];
  wallPolys.forEach(w => {
    for (let i = 0; i < w.pts.length - 1; i++) {
      segments.push({
        ax: w.pts[i].x, ay: w.pts[i].y,
        bx: w.pts[i + 1].x, by: w.pts[i + 1].y,
        r: w.r, kind: w.kind || 'wall'
      });
    }
  });

  // ------------------------- elementos -------------------------
  const bumpers = [
    { x: 150, y: 362, r: 23, hue: 330 },
    { x: 246, y: 362, r: 23, hue: 190 },
    { x: 198, y: 300, r: 23, hue: 48 }
  ];

  const posts = [
    { x: 86, y: 486, r: 9 },
    { x: 310, y: 486, r: 9 }
  ];

  // Alvos de queda (segmentos horizontais: a bola bate por baixo e cai)
  const targets = [
    { x: 121, y: 520, w: 34, r: 6 },
    { x: 161, y: 520, w: 34, r: 6 },
    { x: 201, y: 520, w: 34, r: 6 },
    { x: 241, y: 520, w: 34, r: 6 }
  ];

  // Rolagens (sensores não sólidos) — letras P, I, N
  const rollovers = [
    { x: 148, y: 438, r: 15, label: 'P' },
    { x: 198, y: 438, r: 15, label: 'I' },
    { x: 248, y: 438, r: 15, label: 'N' }
  ];

  // Balanças (triângulos sólidos; a aresta [0]→[1] é a face que dá impulso)
  const slingshots = [
    { pts: [{ x: 58, y: 574 }, { x: 116, y: 640 }, { x: 58, y: 640 }] },
    { pts: [{ x: 338, y: 574 }, { x: 280, y: 640 }, { x: 338, y: 640 }] }
  ];

  // Flippers: em repouso apontam para baixo (~28°), deixando um vão livre de
  // ~32 px entre as pontas (a bola tem 18 px de diâmetro) e sobem 58°.
  const flippers = [
    { side: 'left', px: 96, py: 700, len: 86, r: 10, rest: 28 * Math.PI / 180, up: -30 * Math.PI / 180 },
    { side: 'right', px: 300, py: 700, len: 86, r: 10, rest: 152 * Math.PI / 180, up: 210 * Math.PI / 180 }
  ];

  const lane = { x0: 384, x1: 428, floorY: 796, parkX: 406, parkY: 783 };

  // Contorno externo (usado como clip do campo)
  const clipPoly = arcPts.concat([{ x: 428, y: H }, { x: 12, y: H }]);

  // pontos de "estrelas" determinísticos para a textura
  const stars = (function () {
    let seed = 1337;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    const out = [];
    for (let i = 0; i < 120; i++) {
      out.push({ x: 16 + rnd() * 400, y: 30 + rnd() * 745, r: 0.6 + rnd() * 1.6, a: 0.06 + rnd() * 0.16 });
    }
    return out;
  })();

  // luzes decorativas do arco
  const arcLights = [];
  for (let i = 0; i <= 14; i++) {
    const a = Math.PI + (Math.PI * i) / 14;
    arcLights.push({
      x: ARC.cx + Math.cos(a) * (ARC.r - 15),
      y: ARC.cy + Math.sin(a) * (ARC.r - 15)
    });
  }

  // ------------------------- desenho -------------------------
  function polyPath(ctx, pts) {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  }

  // withFx = false → desenha só o fundo estático (usado no cache offscreen)
  function drawStatic(ctx, time, withFx) {
    if (withFx === undefined) withFx = true;
    time = time || 0;

    ctx.fillStyle = '#04070e';
    ctx.fillRect(0, 0, W, H);

    // ---------- campo (recortado) ----------
    ctx.save();
    polyPath(ctx, clipPoly);
    ctx.closePath();
    ctx.clip();

    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#17224d');
    g.addColorStop(0.42, '#0d1431');
    g.addColorStop(1, '#070b18');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // brilho superior
    const rg = ctx.createRadialGradient(198, 120, 8, 198, 120, 330);
    rg.addColorStop(0, 'rgba(64, 150, 255, .26)');
    rg.addColorStop(0.55, 'rgba(64, 150, 255, .07)');
    rg.addColorStop(1, 'rgba(64, 150, 255, 0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);

    // estrelas
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      ctx.globalAlpha = s.a;
      ctx.fillStyle = '#cfe4ff';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // faixas do canal de lançamento
    const lg = ctx.createLinearGradient(lane.x0, 0, lane.x1, 0);
    lg.addColorStop(0, 'rgba(255, 210, 74, .14)');
    lg.addColorStop(0.5, 'rgba(255, 210, 74, .02)');
    lg.addColorStop(1, 'rgba(255, 210, 74, .14)');
    ctx.fillStyle = lg;
    ctx.fillRect(lane.x0, 0, lane.x1 - lane.x0, H);

    // área de dreno
    const dg = ctx.createLinearGradient(0, 690, 0, H);
    dg.addColorStop(0, 'rgba(255, 62, 165, 0)');
    dg.addColorStop(1, 'rgba(255, 62, 165, .24)');
    ctx.fillStyle = dg;
    ctx.fillRect(12, 690, 372, 110);

    // texto decorativo vertical junto à parede esquerda
    ctx.save();
    ctx.translate(30, 640);
    ctx.rotate(-Math.PI / 2);
    ctx.font = '700 13px "Trebuchet MS", sans-serif';
    ctx.fillStyle = 'rgba(150, 190, 255, .17)';
    ctx.textAlign = 'left';
    ctx.fillText('P I N B A L L   B R A S I L', 0, 0);
    ctx.restore();

    ctx.font = '700 10px "Trebuchet MS", sans-serif';
    ctx.fillStyle = 'rgba(255, 62, 165, .45)';
    ctx.textAlign = 'center';
    ctx.fillText('D R E N O', 198, 788);

    // linhas decorativas
    ctx.strokeStyle = 'rgba(120, 170, 255, .10)';
    ctx.lineWidth = 1;
    [244, 566, 640].forEach(y => {
      ctx.beginPath();
      ctx.moveTo(16, y);
      ctx.lineTo(380, y);
      ctx.stroke();
    });

    ctx.restore();

    // ---------- paredes ----------
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    wallPolys.forEach(w => {
      polyPath(ctx, w.pts);
      ctx.strokeStyle = w.kind === 'arc' ? 'rgba(41, 224, 255, .22)' : 'rgba(120, 160, 230, .20)';
      ctx.lineWidth = w.r * 2 + 12;
      ctx.stroke();

      polyPath(ctx, w.pts);
      ctx.strokeStyle = '#0b1022';
      ctx.lineWidth = w.r * 2 + 2;
      ctx.stroke();

      polyPath(ctx, w.pts);
      ctx.strokeStyle = '#7f93bb';
      ctx.lineWidth = w.r * 2;
      ctx.stroke();

      polyPath(ctx, w.pts);
      ctx.strokeStyle = 'rgba(255, 255, 255, .5)';
      ctx.lineWidth = Math.max(1.2, w.r * 0.7);
      ctx.stroke();
    });

    // Neon do arco e luzes: no modo estático (cache) nada é desenhado aqui —
    // o render() anima ambos a cada quadro para não duplicar o traçado.
    if (withFx) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.shadowColor = 'rgba(255, 62, 165, .9)';
      ctx.shadowBlur = 16;
      ctx.strokeStyle = 'rgba(255, 120, 200, .85)';
      ctx.lineWidth = 3;
      ctx.setLineDash([24, 16]);
      ctx.lineDashOffset = -time * 46;
      polyPath(ctx, arcPts.slice(1, arcPts.length - 1));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // guia do canal
    ctx.strokeStyle = 'rgba(255, 210, 74, .22)';
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.moveTo(406, 262);
    ctx.lineTo(406, 778);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  return {
    W, H, R, WALL_R, ARC, lane, arcPts,
    wallPolys, segments, bumpers, posts, targets, rollovers, slingshots, flippers,
    clipPoly, arcLights, polyPath, drawStatic
  };
})();
