import { jsPDF } from "jspdf";
import { RdoTempPhoto } from "./rdoPhotoStore";

export type WeatherOption = "sol" | "nublado" | "chuva";

export interface RdoTeamSection {
  id: string;
  name: string;
  membersText: string;
  commandText: string;
  supervisorGroup?: string;
  blockGroup?: string;
  groupLabel?: string;
  location: string;
  taskDescription: string;
  statusLabel: string;
  photos: RdoTempPhoto[];
}

export interface RdoAbsentEmployee {
  name: string;
  role: string;
  teamName?: string;
  type: "absence" | "justified_absence" | "suspension";
  typeLabel: string;
  observation?: string;
}

export interface RdoPdfPayload {
  date: string; // YYYY-MM-DD
  dateFormatted: string;
  weekdayFormatted: string;
  weatherMorning: WeatherOption;
  weatherAfternoon: WeatherOption;
  reporterName: string;
  worksiteName: string;
  generalNotes: string;
  groupMode?: "bloco" | "encarregado" | "none";
  groupBySupervisor?: boolean;
  manpower: {
    totalActive: number;
    present: number;
    halfPresence: number;
    absent: number;
    justified: number;
    suspended: number;
  };
  absences?: RdoAbsentEmployee[];
  sections: RdoTeamSection[];
}

const WEATHER_LABELS: Record<WeatherOption, string> = {
  sol: "Ensolarado / Bom",
  nublado: "Nublado",
  chuva: "Chuvoso",
};

const LOGO_URL = "https://i.postimg.cc/vDR995Gc/LOGO-BUDDY-TO-WEB-DESIGN.jpg";

async function loadLogoDataUrl(): Promise<string | null> {
  try {
    const res = await fetch(LOGO_URL, { mode: "cors" });
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function generateAndDownloadRdoPdf(payload: RdoPdfPayload): Promise<string> {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
    compress: true,
  });

  const pageW = 210;
  const pageH = 297;
  const margin = 10;
  const contentW = pageW - margin * 2;
  let y = margin;

  const logoDataUrl = await loadLogoDataUrl();

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > pageH - 16) {
      doc.addPage();
      y = margin + 4;
    }
  };

  // ── 1. CABEÇALHO EXECUTIVO ─────────────────────────────────────────────────
  doc.setFillColor(15, 23, 42); // Slate-900
  doc.roundedRect(margin, y, contentW, 24, 2.5, 2.5, "F");

  if (logoDataUrl) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(margin + 3, y + 3, 28, 18, 1.5, 1.5, "F");
      doc.addImage(logoDataUrl, "JPEG", margin + 4.5, y + 4.5, 25, 15, undefined, "FAST");
    } catch {}
  }

  const titleX = logoDataUrl ? margin + 35 : margin + 5;
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13.5);
  doc.text("RELATÓRIO DIÁRIO DE OBRA (RDO FOTOGRÁFICO)", titleX, y + 9.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `${payload.worksiteName || "Buddy & Genecy Construtora LTDA"}  •  CNPJ: 50.251.097/0001-83`,
    titleX,
    y + 15.2
  );
  doc.text(
    `Data: ${payload.dateFormatted} (${payload.weekdayFormatted})   |   Responsável: ${payload.reporterName || "Apontamento de Obra"}`,
    titleX,
    y + 20.2
  );

  y += 28;

  // ── 2. QUADRO DE CLIMA & EFETIVO DO DIA ────────────────────────────────────
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, contentW, 18, 2, 2, "FD");

  // Clima (Esquerda)
  doc.setTextColor(71, 85, 105);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.text("CONDIÇÃO CLIMÁTICA", margin + 4, y + 5.5);

  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text(`Manhã: ${WEATHER_LABELS[payload.weatherMorning]}`, margin + 4, y + 10.8);
  doc.text(`Tarde: ${WEATHER_LABELS[payload.weatherAfternoon]}`, margin + 4, y + 15.2);

  // Linha divisória vertical
  doc.setDrawColor(226, 232, 240);
  doc.line(margin + 58, y + 3, margin + 58, y + 15);

  // Efetivo (Direita)
  const efX = margin + 62;
  doc.setTextColor(71, 85, 105);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.text("RESUMO DO EFETIVO EM OBRA (PONTO DO DIA)", efX, y + 5.5);

  const totalPhotosAll = payload.sections.reduce((acc, s) => acc + s.photos.length, 0);
  const kpis = [
    { lbl: "Presentes", val: String(payload.manpower.present), color: [5, 150, 105] as [number, number, number] },
    { lbl: "Meia Pres.", val: String(payload.manpower.halfPresence), color: [217, 119, 6] as [number, number, number] },
    { lbl: "Faltas", val: String(payload.manpower.absent), color: [220, 38, 38] as [number, number, number] },
    { lbl: "Justif.", val: String(payload.manpower.justified), color: [180, 83, 9] as [number, number, number] },
    { lbl: "Equipes", val: String(payload.sections.length), color: [37, 99, 235] as [number, number, number] },
    { lbl: "Fotos", val: String(totalPhotosAll), color: [15, 23, 42] as [number, number, number] },
  ];

  const kpiStep = (contentW - 64) / kpis.length;
  kpis.forEach((k, idx) => {
    const xPos = efX + idx * kpiStep;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(k.color[0], k.color[1], k.color[2]);
    doc.text(k.val, xPos, y + 12);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(k.lbl, xPos, y + 15.6);
  });

  y += 23;

  // ── 3. SEÇÕES POR EQUIPE + FOTOS EM GRADE AMPLIADA ─────────────────────────
  const photoGap = 3.5;
  const colW = (contentW - photoGap) / 2;
  const photoBoxH = 82; // altura ampliada de cada moldura fotográfica (mm)
  const singlePhotoW = 136; // largura ampliada quando a equipe tem apenas 1 foto
  const singlePhotoH = 88; // permite até 2 equipes completas com foto grande por página A4

  const activeGroupMode =
    payload.groupMode || (payload.groupBySupervisor ? "encarregado" : "none");

  let lastGroupBanner: string | null = null;

  for (let sIdx = 0; sIdx < payload.sections.length; sIdx++) {
    const sec = payload.sections[sIdx];

    // Define o título da faixa separadora (Bloco A / Bloco B ou Encarregado)
    let bannerTitle: string | null = null;
    if (activeGroupMode === "bloco") {
      const grp = (sec.groupLabel || sec.blockGroup || "").trim();
      if (grp) bannerTitle = grp.toUpperCase();
    } else if (activeGroupMode === "encarregado") {
      const grp = (sec.groupLabel || sec.supervisorGroup || "").trim();
      if (grp) {
        bannerTitle =
          grp === "Registros Gerais da Obra"
            ? grp.toUpperCase()
            : `ENCARREGADO: ${grp.toUpperCase()}`;
      }
    }

    // Prepara texto quebrado com a fonte exata para calcular altura real sem encostar na borda
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.2);
    const taskLines = doc.splitTextToSize(
      `Serviço / Tarefa: ${sec.taskDescription || "Não especificado"}`,
      contentW - 10
    );
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    const memberLines = sec.membersText
      ? doc.splitTextToSize(`Integrantes: ${sec.membersText}`, contentW - 10)
      : [];

    const headerH =
      10 +
      taskLines.length * 4 +
      memberLines.length * 3.8 +
      (sec.commandText || sec.location ? 4.5 : 0);

    const needsGroupBanner = Boolean(bannerTitle && bannerTitle !== lastGroupBanner);
    const firstRowPhotoH = sec.photos.length === 1 ? singlePhotoH : photoBoxH;
    const minBlockNeeded =
      (needsGroupBanner ? 10 : 0) +
      headerH +
      (sec.photos.length > 0 ? firstRowPhotoH + 14 : 6);
    ensureSpace(minBlockNeeded);

    // Faixa separadora (Bloco A / Bloco B / Encarregado)
    if (needsGroupBanner && bannerTitle) {
      lastGroupBanner = bannerTitle;
      if (activeGroupMode === "bloco") {
        if (bannerTitle.includes("BLOCO A")) {
          doc.setFillColor(29, 78, 216); // Blue-700 para destacar Bloco A
        } else if (bannerTitle.includes("BLOCO B")) {
          doc.setFillColor(15, 118, 110); // Teal-700 para destacar Bloco B
        } else {
          doc.setFillColor(51, 65, 85); // Slate-700 para outras frentes / geral
        }
      } else {
        doc.setFillColor(30, 41, 59); // Slate-800
      }
      doc.roundedRect(margin, y, contentW, 8, 1.5, 1.5, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.setTextColor(255, 255, 255);
      doc.text(bannerTitle, margin + 4, y + 5.4);
      y += 10;
    }

    // Cabeçalho da Equipe
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(margin, y, contentW, headerH, 2, 2, "FD");

    // Faixa lateral de destaque azul escuro
    doc.setFillColor(15, 23, 42);
    doc.rect(margin, y, 2.2, headerH, "F");

    let curY = y + 5.5;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(`${sIdx + 1}. ${sec.name}`, margin + 5, curY);

    // Badge de status e contagem de fotos à direita
    const badgeText = `${sec.statusLabel}  •  ${sec.photos.length} foto${sec.photos.length !== 1 ? "s" : ""}`;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);
    doc.text(badgeText, margin + contentW - 4, curY, { align: "right" });

    curY += 4.5;

    if (sec.commandText || sec.location) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.8);
      doc.setTextColor(71, 85, 105);
      const metaParts: string[] = [];
      if (sec.location) metaParts.push(`Local/Frente: ${sec.location}`);
      if (sec.commandText) metaParts.push(`Comando: ${sec.commandText}`);
      doc.text(metaParts.join("   |   "), margin + 5, curY);
      curY += 4.2;
    }

    if (memberLines.length > 0) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.8);
      doc.setTextColor(51, 65, 85);
      doc.text(memberLines, margin + 5, curY);
      curY += memberLines.length * 3.8;
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text(taskLines, margin + 5, curY);

    y += headerH + 3;

    // Grade de Fotos (ampliada: 1 foto centralizada grande ou 2 colunas ampliadas)
    if (sec.photos.length === 0) {
      doc.setFont("helvetica", "italic");
      doc.setFontSize(7.8);
      doc.setTextColor(148, 163, 184);
      doc.text("Nenhuma foto registrada para esta equipe nesta ronda.", margin + 5, y + 3);
      y += 8;
    } else if (sec.photos.length === 1) {
      const photo = sec.photos[0];
      const captionH = 8.5;
      const rowH = singlePhotoH + captionH + 3;
      ensureSpace(rowH);

      const boxX = margin + (contentW - singlePhotoW) / 2;
      const boxY = y;

      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(boxX, boxY, singlePhotoW, singlePhotoH + captionH, 1.5, 1.5, "FD");

      const imgPad = 1;
      const maxImgW = singlePhotoW - imgPad * 2;
      const maxImgH = singlePhotoH - imgPad * 2;
      const ratio = photo.width && photo.height ? photo.width / photo.height : 4 / 3;

      let drawW = maxImgW;
      let drawH = drawW / ratio;
      if (drawH > maxImgH) {
        drawH = maxImgH;
        drawW = drawH * ratio;
      }

      const imgX = boxX + (singlePhotoW - drawW) / 2;
      const imgY = boxY + imgPad + (maxImgH - drawH) / 2;

      doc.setFillColor(241, 245, 249);
      doc.rect(boxX + imgPad, boxY + imgPad, maxImgW, maxImgH, "F");

      try {
        doc.addImage(photo.dataUrl, "JPEG", imgX, imgY, drawW, drawH, undefined, "FAST");
      } catch {}

      doc.setFillColor(15, 23, 42);
      doc.roundedRect(boxX + singlePhotoW - 16, boxY + 2.5, 13.5, 4.8, 1, 1, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.5);
      doc.setTextColor(255, 255, 255);
      doc.text(photo.capturedAt || "--:--", boxX + singlePhotoW - 9.25, boxY + 5.8, { align: "center" });

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.8);
      doc.setTextColor(30, 41, 59);
      const capText = photo.caption?.trim()
        ? photo.caption.trim()
        : `Foto 1 — ${sec.name} (${photo.capturedAt})`;
      const trimmedCap = doc.splitTextToSize(capText, singlePhotoW - 4)[0] || capText;
      doc.text(trimmedCap, boxX + 2.5, boxY + singlePhotoH + 5.3);

      y += rowH;
    } else {
      for (let i = 0; i < sec.photos.length; i += 2) {
        const pair = sec.photos.slice(i, i + 2);
        const captionH = 8.5;
        const rowH = photoBoxH + captionH + 3;

        ensureSpace(rowH);

        pair.forEach((photo, colIdx) => {
          const boxX = margin + colIdx * (colW + photoGap);
          const boxY = y;

          // Moldura externa
          doc.setFillColor(255, 255, 255);
          doc.setDrawColor(203, 213, 225);
          doc.roundedRect(boxX, boxY, colW, photoBoxH + captionH, 1.5, 1.5, "FD");

          // Área da foto com preservação de proporção (contain)
          const imgPad = 1;
          const maxImgW = colW - imgPad * 2;
          const maxImgH = photoBoxH - imgPad * 2;
          const ratio = photo.width && photo.height ? photo.width / photo.height : 4 / 3;

          let drawW = maxImgW;
          let drawH = drawW / ratio;
          if (drawH > maxImgH) {
            drawH = maxImgH;
            drawW = drawH * ratio;
          }

          const imgX = boxX + (colW - drawW) / 2;
          const imgY = boxY + imgPad + (maxImgH - drawH) / 2;

          // Fundo cinza clarinho atrás da foto
          doc.setFillColor(241, 245, 249);
          doc.rect(boxX + imgPad, boxY + imgPad, maxImgW, maxImgH, "F");

          try {
            doc.addImage(photo.dataUrl, "JPEG", imgX, imgY, drawW, drawH, undefined, "FAST");
          } catch {}

          // Selo de horário no canto superior direito da foto
          doc.setFillColor(15, 23, 42);
          doc.roundedRect(boxX + colW - 16, boxY + 2.5, 13.5, 4.8, 1, 1, "F");
          doc.setFont("helvetica", "bold");
          doc.setFontSize(6.5);
          doc.setTextColor(255, 255, 255);
          doc.text(photo.capturedAt || "--:--", boxX + colW - 9.25, boxY + 5.8, { align: "center" });

          // Legenda abaixo da foto
          doc.setFont("helvetica", "normal");
          doc.setFontSize(7.5);
          doc.setTextColor(30, 41, 59);
          const capText = photo.caption?.trim()
            ? photo.caption.trim()
            : `Foto ${i + colIdx + 1} — ${sec.name} (${photo.capturedAt})`;
          const trimmedCap = doc.splitTextToSize(capText, colW - 4)[0] || capText;
          doc.text(trimmedCap, boxX + 2.5, boxY + photoBoxH + 5.2);
        });

        y += rowH;
      }
    }

    y += 3;
  }

  // ── 4. OCORRÊNCIAS GERAIS DO DIA ───────────────────────────────────────────
  if (payload.generalNotes.trim()) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    const noteLines = doc.splitTextToSize(payload.generalNotes.trim(), contentW - 8);
    const boxH = Math.max(16, noteLines.length * 4.4 + 10);
    ensureSpace(boxH + 6);

    doc.setFillColor(255, 251, 235);
    doc.setDrawColor(252, 211, 77);
    doc.roundedRect(margin, y, contentW, boxH, 2, 2, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(146, 64, 14);
    doc.text("OCORRÊNCIAS E OBSERVAÇÕES GERAIS DA OBRA", margin + 4, y + 5.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);
    doc.text(noteLines, margin + 4, y + 10.5);

    y += boxH + 6;
  }

  // ── 5. RELAÇÃO DE AUSÊNCIAS / FALTAS DO DIA (NO FIM DO RELATÓRIO) ──────────
  const absences = payload.absences || [];
  if (absences.length === 0) {
    ensureSpace(10);
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(167, 243, 208);
    doc.roundedRect(margin, y, contentW, 7.5, 1.5, 1.5, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.8);
    doc.setTextColor(6, 95, 70);
    doc.text("AUSÊNCIAS NO DIA: Nenhuma falta ou ausência registrada no ponto de hoje.", margin + 4, y + 5);
    y += 11;
  } else {
    const colNameW = 56;
    const colRoleW = 50;
    const colTypeW = 30;
    const colObsW = contentW - colNameW - colRoleW - colTypeW - 6;

    const drawAbsencesHeader = (continuation = false) => {
      ensureSpace(16);
      doc.setFillColor(185, 28, 28); // Red-700
      doc.roundedRect(margin, y, contentW, 7, 1.5, 1.5, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(255, 255, 255);
      doc.text(
        continuation
          ? `RELAÇÃO DE AUSÊNCIAS / FALTAS DO DIA (continuação)`
          : `RELAÇÃO DE AUSÊNCIAS / FALTAS DO DIA (${absences.length} colaborador${absences.length !== 1 ? "es" : ""})`,
        margin + 3.5,
        y + 4.8
      );
      y += 7;

      // Cabeçalho das colunas
      doc.setFillColor(254, 242, 242);
      doc.setDrawColor(252, 165, 165);
      doc.rect(margin, y, contentW, 5.5, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7);
      doc.setTextColor(127, 29, 29);
      doc.text("Colaborador", margin + 3, y + 3.8);
      doc.text("Função / Equipe", margin + 3 + colNameW, y + 3.8);
      doc.text("Tipo", margin + 3 + colNameW + colRoleW, y + 3.8);
      doc.text("Observação", margin + 3 + colNameW + colRoleW + colTypeW, y + 3.8);
      y += 5.5;
    };

    drawAbsencesHeader(false);

    absences.forEach((ab, idx) => {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.4);

      const roleTeamText = ab.teamName ? `${ab.role} (${ab.teamName})` : ab.role || "-";
      const obsText = ab.observation?.trim() || "—";

      const nameLines = doc.splitTextToSize(ab.name, colNameW - 3);
      const roleLines = doc.splitTextToSize(roleTeamText, colRoleW - 3);
      const obsLines = doc.splitTextToSize(obsText, colObsW - 2);
      const maxLines = Math.max(nameLines.length, roleLines.length, obsLines.length, 1);
      const rowH = Math.max(5.8, maxLines * 3.6 + 2.2);

      if (y + rowH > pageH - 16) {
        doc.addPage();
        y = margin + 4;
        drawAbsencesHeader(true);
      }

      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
      } else {
        doc.setFillColor(255, 255, 255);
      }
      doc.setDrawColor(226, 232, 240);
      doc.rect(margin, y, contentW, rowH, "FD");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.4);
      doc.setTextColor(15, 23, 42);
      doc.text(nameLines, margin + 3, y + 3.8);

      doc.setFont("helvetica", "normal");
      doc.setTextColor(71, 85, 105);
      doc.text(roleLines, margin + 3 + colNameW, y + 3.8);

      doc.setFont("helvetica", "bold");
      if (ab.type === "absence") doc.setTextColor(220, 38, 38);
      else if (ab.type === "justified_absence") doc.setTextColor(180, 83, 9);
      else doc.setTextColor(51, 65, 85);
      doc.text(ab.typeLabel, margin + 3 + colNameW + colRoleW, y + 3.8);

      doc.setFont("helvetica", "normal");
      doc.setTextColor(71, 85, 105);
      doc.text(obsLines, margin + 3 + colNameW + colRoleW + colTypeW, y + 3.8);

      y += rowH;
    });

    y += 5;
  }

  // ── 6. CAMPO DE ASSINATURAS ────────────────────────────────────────────────
  ensureSpace(26);
  y += 8;
  const sigW = (contentW - 18) / 2;

  doc.setDrawColor(100, 116, 139);
  doc.line(margin, y + 8, margin + sigW, y + 8);
  doc.line(margin + sigW + 18, y + 8, margin + contentW, y + 8);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);
  doc.text(payload.reporterName || "Apontador / Encarregado de Obra", margin + sigW / 2, y + 12.5, {
    align: "center",
  });
  doc.text("Engenheiro Responsável / Fiscalização", margin + sigW + 18 + sigW / 2, y + 12.5, {
    align: "center",
  });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text("Responsável pelo Registro Fotográfico", margin + sigW / 2, y + 16, { align: "center" });
  doc.text("Buddy & Genecy Construtora LTDA", margin + sigW + 18 + sigW / 2, y + 16, { align: "center" });

  // ── 6. RODAPÉ E NUMERAÇÃO DE PÁGINAS ───────────────────────────────────────
  const totalPages = doc.getNumberOfPages();
  const generatedNow = new Date().toLocaleString("pt-BR");
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, pageH - 11, pageW - margin, pageH - 11);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `PontoObra — RDO Fotográfico de ${payload.dateFormatted} • Gerado em ${generatedNow}`,
      margin,
      pageH - 7
    );
    doc.text(`Página ${p} de ${totalPages}`, pageW - margin, pageH - 7, { align: "right" });
  }

  const [yy, mm, dd] = payload.date.split("-");
  const fileName = `${dd}-${mm}-${yy}_RDO_N&J_HOUSE.pdf`;
  doc.save(fileName);
  return fileName;
}
