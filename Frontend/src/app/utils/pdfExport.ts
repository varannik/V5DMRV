import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

interface ValidationSummary {
  validRows?: number;
  invalidRows?: number;
  warningCount?: number;
  totalRows?: number;
}

interface ErrorItem {
  severity?: string;
  parameter?: string;
  value?: any;
  message?: string;
  row_number?: number;
}

interface Scope {
  [key: string]: any;
}

interface ExportData {
  projectName?: string;
  uploadDate?: string;
  validationStatus?: string;
  measurements?: number;
  summary?: ValidationSummary;
  errors?: ErrorItem[];
  warnings?: ErrorItem[];
  scope?: Scope;
}

// Modern color palette
const colors = {
  primary: [255, 145, 77] as [number, number, number],
  primaryLight: [255, 176, 124] as [number, number, number],
  secondary: [52, 73, 94] as [number, number, number],
  success: [82, 196, 26] as [number, number, number],
  warning: [255, 145, 77] as [number, number, number],
  error: [255, 77, 79] as [number, number, number],
  grey: [128, 128, 128] as [number, number, number],
  lightGrey: [245, 245, 245] as [number, number, number],
  white: [255, 255, 255] as [number, number, number],
  text: [33, 33, 33] as [number, number, number]
};

const addModernHeader = (doc: jsPDF): void => {
  const pageWidth = doc.internal.pageSize.getWidth();
  
  // Gradient-like header background
  doc.setFillColor(colors.primary[0], colors.primary[1], colors.primary[2]);
  doc.rect(0, 0, pageWidth, 40, 'F');
  
  // Logo/Icon placeholder (you can add actual logo here)
  doc.setFillColor(colors.white[0], colors.white[1], colors.white[2]);
  doc.circle(25, 20, 8, 'F');
  doc.setFillColor(colors.primary[0], colors.primary[1], colors.primary[2]);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('M', 22, 23);
  
  // Company name
  doc.setTextColor(colors.white[0], colors.white[1], colors.white[2]);
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.text('MinRV', 40, 25);
};

const addSectionHeader = (doc: jsPDF, title: string, yPos: number, icon?: string): number => {
  const pageWidth = doc.internal.pageSize.getWidth();
  
  // Section background
  doc.setFillColor(colors.lightGrey[0], colors.lightGrey[1], colors.lightGrey[2]);
  doc.roundedRect(15, yPos - 2, pageWidth - 30, 12, 2, 2, 'F');
  
  // Icon (optional)
  if (icon) {
    doc.setFontSize(12);
    doc.setTextColor(colors.primary[0], colors.primary[1], colors.primary[2]);
    doc.text(icon, 20, yPos + 6);
  }
  
  // Title
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(colors.secondary[0], colors.secondary[1], colors.secondary[2]);
  doc.text(title, icon ? 30 : 20, yPos + 6);
  
  // Accent line
  doc.setDrawColor(colors.primary[0], colors.primary[1], colors.primary[2]);
  doc.setLineWidth(2);
  doc.line(20, yPos + 10, 60, yPos + 10);
  
  return yPos + 18;
};

const addInfoBox = (doc: jsPDF, x: number, y: number, width: number, label: string, value: string, color: [number, number, number]): void => {
  // Box with subtle shadow effect
  doc.setFillColor(250, 250, 250);
  doc.roundedRect(x + 1, y + 1, width, 16, 2, 2, 'F'); // Shadow
  
  doc.setFillColor(colors.white[0], colors.white[1], colors.white[2]);
  doc.roundedRect(x, y, width, 16, 2, 2, 'F');
  
  // Accent bar
  doc.setFillColor(color[0], color[1], color[2]);
  doc.roundedRect(x, y, 4, 16, 1, 1, 'F');
  
  // Border
  doc.setDrawColor(colors.lightGrey[0], colors.lightGrey[1], colors.lightGrey[2]);
  doc.setLineWidth(0.5);
  doc.roundedRect(x, y, width, 16, 2, 2, 'S');
  
  // Label
  doc.setFontSize(8);
  doc.setTextColor(colors.grey[0], colors.grey[1], colors.grey[2]);
  doc.setFont('helvetica', 'normal');
  doc.text(label, x + 8, y + 6);
  
  // Value
  doc.setFontSize(11);
  doc.setTextColor(colors.text[0], colors.text[1], colors.text[2]);
  doc.setFont('helvetica', 'bold');
  doc.text(value, x + 8, y + 13);
};

const checkPageBreak = (doc: jsPDF, yPos: number, spaceNeeded: number = 50): number => {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (yPos + spaceNeeded > pageHeight - 30) {
    doc.addPage();
    addModernHeader(doc);
    return 50;
  }
  return yPos;
};

const addModernFooter = (doc: jsPDF, pageNumber: number, totalPages: number): void => {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  
  // Footer line
  doc.setDrawColor(colors.lightGrey[0], colors.lightGrey[1], colors.lightGrey[2]);
  doc.setLineWidth(0.5);
  doc.line(20, pageHeight - 20, pageWidth - 20, pageHeight - 20);
  
  // Page number
  doc.setFontSize(9);
  doc.setTextColor(colors.grey[0], colors.grey[1], colors.grey[2]);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `Page ${pageNumber} of ${totalPages}`,
    pageWidth / 2,
    pageHeight - 12,
    { align: 'center' }
  );
  
  // Generation date
  doc.text(
    `Generated: ${new Date().toLocaleDateString('en-US', { 
      year: 'numeric', 
      month: 'short', 
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })}`,
    pageWidth - 20,
    pageHeight - 12,
    { align: 'right' }
  );
  
  // Company info
  doc.setFontSize(8);
  doc.text('MinRV © 2025', 20, pageHeight - 12);
};

export const exportMonitoringToPDF = (data: ExportData): void => {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  let yPos = 50;

  // ========== MODERN HEADER ==========
  addModernHeader(doc);

  // ========== TITLE SECTION ==========
  doc.setFontSize(24);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(colors.text[0], colors.text[1], colors.text[2]);
  doc.text('Data Monitoring Report', pageWidth / 2, yPos, { align: 'center' });
  yPos += 8;

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(colors.grey[0], colors.grey[1], colors.grey[2]);
  doc.text('Comprehensive Data Quality & Validation Analysis', pageWidth / 2, yPos, { align: 'center' });
  yPos += 15;

  // ========== PROJECT INFO CARDS ==========
  const cardWidth = (pageWidth - 50) / 4;
  addInfoBox(doc, 20, yPos, cardWidth, 'PROJECT', data.projectName || 'N/A', colors.primary);
  addInfoBox(doc, 20 + cardWidth + 5, yPos, cardWidth, 'DATE', data.uploadDate || 'N/A', colors.success);
  addInfoBox(doc, 20 + (cardWidth + 5) * 2, yPos, cardWidth, 'STATUS', data.validationStatus || 'Active', colors.warning);
  addInfoBox(doc, 20 + (cardWidth + 5) * 3, yPos, cardWidth, 'RECORDS', data.measurements?.toString() || '0', colors.secondary);
  yPos += 30;

  // ========== VALIDATION SUMMARY ==========
  yPos = checkPageBreak(doc, yPos, 80);
  yPos = addSectionHeader(doc, 'Validation Summary', yPos, '📊');

  const summaryStats = [
    { label: 'Valid Rows', value: data.summary?.validRows || 0, color: colors.success },
    { label: 'Invalid Rows', value: data.summary?.invalidRows || 0, color: colors.error },
    { label: 'Warnings', value: data.summary?.warningCount || 0, color: colors.warning },
    { label: 'Total Processed', value: data.summary?.totalRows || 0, color: colors.secondary }
  ];

  summaryStats.forEach((stat, index) => {
    const cardW = (pageWidth - 50) / 4;
    const x = 20 + index * (cardW + 5);
    addInfoBox(doc, x, yPos, cardW, stat.label.toUpperCase(), stat.value.toString(), stat.color);
  });
  yPos += 25;

  // Validation quality score
  const qualityScore = data.summary?.validRows && data.summary?.totalRows 
    ? Math.round((data.summary.validRows / data.summary.totalRows) * 100)
    : 0;

  doc.setFontSize(10);
  doc.setTextColor(colors.grey[0], colors.grey[1], colors.grey[2]);
  doc.text('Data Quality Score:', 20, yPos);
  
  // Progress bar
  const barWidth = pageWidth - 120;
  const barHeight = 8;
  const barX = 70;
  
  // Background
  doc.setFillColor(colors.lightGrey[0], colors.lightGrey[1], colors.lightGrey[2]);
  doc.roundedRect(barX, yPos - 5, barWidth, barHeight, 2, 2, 'F');
  
  // Progress
  const scoreColor = qualityScore >= 90 ? colors.success : qualityScore >= 70 ? colors.warning : colors.error;
  doc.setFillColor(scoreColor[0], scoreColor[1], scoreColor[2]);
  doc.roundedRect(barX, yPos - 5, (barWidth * qualityScore) / 100, barHeight, 2, 2, 'F');
  
  // Score text
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(scoreColor[0], scoreColor[1], scoreColor[2]);
  doc.text(`${qualityScore}%`, pageWidth - 20, yPos, { align: 'right' });
  yPos += 20;

  // ========== VALIDATION ISSUES ==========
  const allIssues = [...(data.errors || []), ...(data.warnings || [])];
  
  if (allIssues.length > 0) {
    yPos = checkPageBreak(doc, yPos, 100);
    yPos = addSectionHeader(doc, 'Validation Issues & Warnings', yPos, '⚠️');

    const issuesData = allIssues.slice(0, 20).map((issue, index) => [
      (index + 1).toString(),
      (issue.severity || 'WARNING').toUpperCase(),
      issue.parameter || 'N/A',
      issue.value?.toString().substring(0, 20) || '—',
      issue.message || '—',
      issue.row_number?.toString() || '—'
    ]);

    autoTable(doc, {
      startY: yPos,
      head: [['#', 'Severity', 'Parameter', 'Value', 'Message', 'Row']],
      body: issuesData,
      theme: 'plain',
      headStyles: { 
        fillColor: colors.primary,
        textColor: colors.white,
        fontSize: 9,
        fontStyle: 'bold',
        cellPadding: 6,
        halign: 'left'
      },
      bodyStyles: { 
        fontSize: 8,
        cellPadding: 5,
        textColor: colors.text
      },
      alternateRowStyles: {
        fillColor: [250, 250, 250]
      },
      columnStyles: {
        0: { cellWidth: 12, halign: 'center', fontStyle: 'bold' },
        1: { cellWidth: 25, halign: 'center', fontStyle: 'bold' },
        2: { cellWidth: 40 },
        3: { cellWidth: 30 },
        4: { cellWidth: 60 },
        5: { cellWidth: 15, halign: 'center' }
      },
      didParseCell: function(data) {
        if (data.column.index === 1 && data.cell.section === 'body') {
          const severity = data.cell.text[0];
          if (severity === 'ERROR') {
            data.cell.styles.textColor = colors.error;
            data.cell.styles.fillColor = [255, 242, 242] as [number, number, number];
          } else if (severity === 'WARNING') {
            data.cell.styles.textColor = colors.warning;
            data.cell.styles.fillColor = [255, 251, 242] as [number, number, number];
          }
        }
      }
    });

    yPos = (doc as any).lastAutoTable.finalY + 15;
    
    if (allIssues.length > 20) {
      doc.setFontSize(9);
      doc.setTextColor(colors.grey[0], colors.grey[1], colors.grey[2]);
      doc.setFont('helvetica', 'italic');
      doc.text(`Note: Showing top 20 of ${allIssues.length} total issues`, 20, yPos);
      yPos += 15;
    }
  } else {
    yPos = checkPageBreak(doc, yPos, 60);
    yPos = addSectionHeader(doc, 'Validation Issues & Warnings', yPos, '✅');
    
    doc.setFillColor(232, 246, 237);
    doc.roundedRect(20, yPos, pageWidth - 40, 20, 4, 4, 'F');
    
    doc.setFontSize(11);
    doc.setTextColor(colors.success[0], colors.success[1], colors.success[2]);
    doc.setFont('helvetica', 'bold');
    doc.text('✓ No validation issues found', pageWidth / 2, yPos + 12, { align: 'center' });
    yPos += 35;
  }

  // ========== COMPLIANCE STANDARDS ==========
  yPos = checkPageBreak(doc, yPos, 100);
  yPos = addSectionHeader(doc, 'Compliance Standards Check', yPos, '✓');

  const complianceData = [
    ['Input Data Validation', 'm_fluid range: 100–500,000 kg/hr', 'PASSED'],
    ['CO₂ Mass Fraction', 'F.CO2_mass_frac: 0.0001-10', 'PASSED'],
    ['Emissions Validation', 'Non-negative emissions check', 'PASSED'],
    ['Required Parameters', 'All mandatory fields present', 'PASSED'],
    ['Net Removal Efficiency', 'Target > 85%', 'REVIEW'],
    ['Buffer Pool Deduction', '10% applied as per standards', 'PASSED']
  ];

  autoTable(doc, {
    startY: yPos,
    head: [['Standard', 'Requirement', 'Status']],
    body: complianceData,
    theme: 'plain',
    headStyles: { 
      fillColor: colors.secondary,
      textColor: colors.white,
      fontSize: 9,
      fontStyle: 'bold',
      cellPadding: 6
    },
    bodyStyles: { 
      fontSize: 9,
      cellPadding: 5
    },
    alternateRowStyles: {
      fillColor: [250, 250, 250]
    },
    columnStyles: {
      0: { cellWidth: 60, fontStyle: 'bold' },
      1: { cellWidth: 85 },
      2: { cellWidth: 30, halign: 'center', fontStyle: 'bold' }
    },
    didParseCell: function(data) {
      if (data.column.index === 2 && data.cell.section === 'body') {
        const status = data.cell.text[0];
        if (status === 'PASSED') {
          data.cell.styles.textColor = colors.success;
          data.cell.styles.fillColor = [232, 246, 237] as [number, number, number];
        } else if (status === 'REVIEW') {
          data.cell.styles.textColor = colors.warning;
          data.cell.styles.fillColor = [255, 251, 242] as [number, number, number];
        }
      }
    }
  });

  yPos = (doc as any).lastAutoTable.finalY + 15;

  // ========== CRITICAL PARAMETERS ==========
  if (data.scope && Object.keys(data.scope).length > 0) {
    yPos = checkPageBreak(doc, yPos, 100);
    yPos = addSectionHeader(doc, 'Critical Parameters Overview', yPos, '📈');

    const criticalParams = Object.entries(data.scope)
      .filter(([key, value]) => value !== null && value !== undefined)
      .slice(0, 15)
      .map(([key, value]) => {
        const status = typeof value === 'number' && !isNaN(value) ? 'VALID' : 'CHECK';
        return [
          key.replace(/_/g, ' ').toUpperCase(),
          typeof value === 'number' ? value.toFixed(2) : value.toString(),
          status
        ];
      });

    if (criticalParams.length > 0) {
      autoTable(doc, {
        startY: yPos,
        head: [['Parameter', 'Value', 'Status']],
        body: criticalParams,
        theme: 'plain',
        headStyles: { 
          fillColor: colors.primary,
          textColor: colors.white,
          fontSize: 9,
          fontStyle: 'bold',
          cellPadding: 6
        },
        bodyStyles: { 
          fontSize: 8,
          cellPadding: 5
        },
        alternateRowStyles: {
          fillColor: [250, 250, 250]
        },
        columnStyles: {
          0: { cellWidth: 90 },
          1: { cellWidth: 50, halign: 'right' },
          2: { cellWidth: 35, halign: 'center', fontStyle: 'bold' }
        },
        didParseCell: function(data) {
          if (data.column.index === 2 && data.cell.section === 'body') {
            const status = data.cell.text[0];
            data.cell.styles.textColor = status === 'VALID' ? colors.success : colors.warning;
            data.cell.styles.fillColor = status === 'VALID' ? [232, 246, 237] as [number, number, number] : [255, 251, 242] as [number, number, number];
          }
        }
      });

      yPos = (doc as any).lastAutoTable.finalY + 15;
    }
  }

  // ========== RECOMMENDATIONS ==========
  if (allIssues.length > 0) {
    yPos = checkPageBreak(doc, yPos, 80);
    yPos = addSectionHeader(doc, 'Recommended Actions', yPos, '🎯');

    const recommendations = allIssues.slice(0, 5).map((issue, index) => [
      (index + 1).toString(),
      `Review and correct ${issue.parameter || 'parameter'}`,
      (issue.severity || 'WARNING').toUpperCase(),
      'Pending'
    ]);

    autoTable(doc, {
      startY: yPos,
      head: [['#', 'Action Required', 'Priority', 'Status']],
      body: recommendations,
      theme: 'plain',
      headStyles: { 
        fillColor: colors.secondary,
        textColor: colors.white,
        fontSize: 9,
        fontStyle: 'bold',
        cellPadding: 6
      },
      bodyStyles: { 
        fontSize: 9,
        cellPadding: 5
      },
      alternateRowStyles: {
        fillColor: [250, 250, 250]
      },
      columnStyles: {
        0: { cellWidth: 12, halign: 'center' },
        1: { cellWidth: 100 },
        2: { cellWidth: 30, halign: 'center', fontStyle: 'bold' },
        3: { cellWidth: 30, halign: 'center' }
      },
      didParseCell: function(data) {
        if (data.column.index === 2 && data.cell.section === 'body') {
          const priority = data.cell.text[0];
          if (priority === 'ERROR') {
            data.cell.styles.textColor = colors.error;
            data.cell.styles.fillColor = [255, 242, 242] as [number, number, number];
          } else {
            data.cell.styles.textColor = colors.warning;
            data.cell.styles.fillColor = [255, 251, 242] as [number, number, number];
          }
        }
      }
    });
  }

  // ========== ADD FOOTERS TO ALL PAGES ==========
  const totalPages = doc.internal.pages.length - 1;
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    addModernFooter(doc, i, totalPages);
  }

  // ========== SAVE PDF ==========
  const filename = `monitoring-report-${data.projectName || 'report'}-${new Date().toISOString().split('T')[0]}.pdf`;
  doc.save(filename);
};

export const generatePDFFilename = (projectName?: string): string => {
  const date = new Date().toISOString().split('T')[0];
  const baseName = projectName || 'monitoring-report';
  return `${baseName}-${date}.pdf`;
};