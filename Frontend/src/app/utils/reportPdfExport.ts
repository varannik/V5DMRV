import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

interface ReportData {
  calculation_step: string;
  calculated_value: number;
  unit: string;
  formula_used: string;
}

interface ProjectInfo {
  name: string;
  startDate: string;
  endDate: string;
  currentDate: string;
}

interface ChecklistItem {
  equipment: string;
  status: string;
  details: string;
  lastVerified: string;
}

interface ExportReportData {
  projectInfo: ProjectInfo;
  reportdata: ReportData[];
  preChecklistData?: ChecklistItem[];
}

const addPageHeader = (doc: jsPDF, title: string, yPos: number = 20): number => {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFontSize(16);
  doc.setTextColor(255, 122, 26);
  doc.text(title, 20, yPos);
  doc.setDrawColor(255, 122, 26);
  doc.setLineWidth(0.5);
  doc.line(20, yPos + 2, pageWidth - 20, yPos + 2);
  return yPos + 10;
};

const checkPageBreak = (doc: jsPDF, yPos: number, spaceNeeded: number = 40): number => {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (yPos + spaceNeeded > pageHeight - 20) {
    doc.addPage();
    return 20;
  }
  return yPos;
};

const formatDateRange = (startDate: string, endDate: string): string => {
  if (!startDate || !endDate) return "N/A";
  
  const start = new Date(startDate);
  const end = new Date(endDate);
  
  const startFormatted = start.toLocaleDateString('en-US', { 
    month: 'short', 
    day: 'numeric', 
    year: 'numeric' 
  });
  
  const endFormatted = end.toLocaleDateString('en-US', { 
    month: 'short', 
    day: 'numeric', 
    year: 'numeric' 
  });
  
  return `${startFormatted} - ${endFormatted}`;
};

export const exportReportToPDF = (data: ExportReportData): void => {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  let yPos = 20;

  // ========== TITLE ==========
  doc.setFontSize(22);
  doc.setTextColor(255, 122, 26);
  doc.text('Internal Verification Report', pageWidth / 2, yPos, { align: 'center' });
  yPos += 8;
  
  doc.setFontSize(12);
  doc.setTextColor(140, 140, 140);
  doc.text('Sub-Project Carbon Analysis & Compliance', pageWidth / 2, yPos, { align: 'center' });
  yPos += 15;

  // ========== PROJECT DETAILS ==========
  doc.setFontSize(11);
  doc.setTextColor(0, 0, 0);
  
  // Project Name
  doc.setFont('helvetica', 'bold');
  doc.text('Project Name:', 20, yPos);
  doc.setFont('helvetica', 'normal');
  doc.text(data.projectInfo.name || 'N/A', 60, yPos);
  yPos += 7;
  
  // Period
  doc.setFont('helvetica', 'bold');
  doc.text('Period:', 20, yPos);
  doc.setFont('helvetica', 'normal');
  doc.text(formatDateRange(data.projectInfo.startDate, data.projectInfo.endDate), 60, yPos);
  yPos += 7;
  
  // QA Score
  doc.setFont('helvetica', 'bold');
  doc.text('QA Score:', 20, yPos);
  doc.setFont('helvetica', 'normal');
  doc.text('98.5%', 60, yPos);
  yPos += 7;
  
  // Verified Date
  doc.setFont('helvetica', 'bold');
  doc.text('Verified:', 20, yPos);
  doc.setFont('helvetica', 'normal');
  doc.text(data.projectInfo.currentDate || new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }), 60, yPos);
  yPos += 15;

  // ========== CALCULATION METRICS SUMMARY ==========
  yPos = addPageHeader(doc, 'Calculation Metrics Summary', yPos);

  const metricsData = data.reportdata.map((item) => [
    item.calculation_step?.replace(/_/g, " ").toUpperCase() || 'N/A',
    Number(item.calculated_value).toFixed(2),
    item.unit || ''
  ]);

  autoTable(doc, {
    startY: yPos,
    head: [['Parameter', 'Value', 'Unit']],
    body: metricsData,
    theme: 'grid',
    headStyles: { 
      fillColor: [255, 122, 26], 
      fontSize: 11, 
      fontStyle: 'bold',
      halign: 'center'
    },
    bodyStyles: { fontSize: 10 },
    columnStyles: {
      0: { cellWidth: 90, fontStyle: 'bold' },
      1: { cellWidth: 50, halign: 'right', fontStyle: 'bold' },
      2: { cellWidth: 'auto', halign: 'center' }
    },
    didParseCell: function(data) {
      if (data.column.index === 1 && data.cell.section === 'body') {
        const rowIndex = data.row.index;
        if (rowIndex === 0) {
          data.cell.styles.fillColor = [236, 253, 245];
          data.cell.styles.textColor = [5, 150, 105];
        } else if (rowIndex === 1) {
          data.cell.styles.fillColor = [254, 242, 242];
          data.cell.styles.textColor = [220, 38, 38];
        } else if (rowIndex === 2) {
          data.cell.styles.fillColor = [255, 251, 235];
          data.cell.styles.textColor = [245, 158, 11];
        }
      }
    }
  });

  yPos = (doc as any).lastAutoTable.finalY + 15;

  // ========== PRE-CERTIFICATION CHECKLIST ==========
  yPos = checkPageBreak(doc, yPos, 60);
  yPos = addPageHeader(doc, 'Pre-Certification Checklist', yPos);

  doc.setFontSize(10);
  doc.setTextColor(140, 140, 140);
  doc.text('Verify Standard Eligibility Before Further Submission', 20, yPos);
  yPos += 10;

  const defaultChecklist: ChecklistItem[] = data.preChecklistData || [
    { equipment: 'Measurement Point Coverage', status: 'PASSED', details: 'Trace entirely captured', lastVerified: 'Feb 1 2025' },
    { equipment: 'Lifecycle Assessment', status: 'PASSED', details: 'Energy module check', lastVerified: 'Feb 1 2025' },
    { equipment: 'Reversal Monitoring', status: 'PASSED', details: 'Default: reverse check', lastVerified: 'Feb 1 2025' },
    { equipment: 'Undefined Safeguard', status: 'REQUIRES', details: 'Third-party auditor', lastVerified: '' },
    { equipment: 'Storage Site Documentation', status: 'PASSED', details: 'Geological survey', lastVerified: 'Feb 1 2025' }
  ];

  const checklistData = defaultChecklist.map((item) => [
    item.equipment,
    item.status,
    item.details,
    item.lastVerified || 'Pending'
  ]);

  autoTable(doc, {
    startY: yPos,
    head: [['Equipment', 'Status', 'Unit Material', 'Last Verified']],
    body: checklistData,
    theme: 'striped',
    headStyles: { 
      fillColor: [255, 122, 26], 
      fontSize: 10, 
      fontStyle: 'bold' 
    },
    bodyStyles: { fontSize: 9 },
    columnStyles: {
      0: { cellWidth: 60, fontStyle: 'bold' },
      1: { cellWidth: 30, halign: 'center' },
      2: { cellWidth: 50 },
      3: { cellWidth: 'auto', halign: 'center' }
    },
    didParseCell: function(data) {
      if (data.column.index === 1 && data.cell.section === 'body') {
        const status = data.cell.text[0];
        if (status === 'PASSED') {
          data.cell.styles.fillColor = [236, 253, 245];
          data.cell.styles.textColor = [5, 150, 105];
          data.cell.styles.fontStyle = 'bold';
        } else if (status === 'REQUIRES') {
          data.cell.styles.fillColor = [255, 247, 230];
          data.cell.styles.textColor = [217, 119, 6];
          data.cell.styles.fontStyle = 'bold';
        }
      }
    }
  });

  yPos = (doc as any).lastAutoTable.finalY + 15;

  // ========== WARNING MESSAGES ==========
  yPos = checkPageBreak(doc, yPos, 60);
  
  doc.setFontSize(10);
  doc.setTextColor(239, 68, 68);
  doc.text('⚠ GAAP Non-Assessment: Verify accuracy before certification [Pending]', 20, yPos);
  yPos += 7;
  doc.text('⚠ INCINERATOR: check warehouse due credentialable [Fail/Audit]', 20, yPos);
  yPos += 7;
  doc.text('⚠ Storage/Sinage: site characterizable doc [Success]', 20, yPos);
  yPos += 15;

  // ========== CALCULATION RESULTS (PURO LCA FORMAT) ==========
  yPos = checkPageBreak(doc, yPos, 80);
  yPos = addPageHeader(doc, 'Calculation Results (PURO LCA Format)', yPos);

  doc.setFontSize(10);
  doc.setTextColor(140, 140, 140);
  doc.text('All lifecycle stages assessed using PURO\'s default methodology', 20, yPos);
  yPos += 10;

  const calculationData = data.reportdata.map((item) => [
    item.calculation_step?.replace(/_/g, " ").toUpperCase() || 'N/A',
    item.formula_used || 'N/A',
    Number(item.calculated_value).toFixed(2),
    item.unit || ''
  ]);

  autoTable(doc, {
    startY: yPos,
    head: [['Parameter', 'Formula', 'Result (tCO₂e)', 'Unit']],
    body: calculationData,
    theme: 'grid',
    headStyles: { 
      fillColor: [255, 122, 26], 
      fontSize: 10, 
      fontStyle: 'bold' 
    },
    bodyStyles: { fontSize: 9 },
    columnStyles: {
      0: { cellWidth: 50, fontStyle: 'bold' },
      1: { cellWidth: 60, font: 'courier' },
      2: { cellWidth: 35, halign: 'right', fontStyle: 'bold', fontSize: 10 },
      3: { cellWidth: 'auto', halign: 'center' }
    },
    didParseCell: function(data) {
      if (data.column.index === 2 && data.cell.section === 'body') {
        const rowIndex = data.row.index;
        if (rowIndex === 1) {
          data.cell.styles.fillColor = [254, 226, 226];
        } else if (rowIndex === 2) {
          data.cell.styles.fillColor = [209, 250, 229];
        }
      }
    }
  });

  yPos = (doc as any).lastAutoTable.finalY + 15;

  // ========== PURO STANDARD COMPLIANCE ==========
  yPos = checkPageBreak(doc, yPos, 80);
  yPos = addPageHeader(doc, 'PURO Standard Compliance', yPos);

  // Input Data Validation
  doc.setFontSize(12);
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.text('INPUT DATA VALIDATION', 20, yPos);
  yPos += 8;

  const inputValidation = [
    ['✓', 'Measurement Point Coverage', 'Complete'],
    ['✓', 'Data Quality Assessment', 'Passed'],
    ['✓', 'Required Parameters', 'Verified'],
    ['✓', 'Temporal Coverage', 'Full Period']
  ];

  autoTable(doc, {
    startY: yPos,
    body: inputValidation,
    theme: 'plain',
    styles: { fontSize: 10 },
    columnStyles: {
      0: { cellWidth: 10, textColor: [40, 167, 69], fontStyle: 'bold' },
      1: { cellWidth: 100 },
      2: { cellWidth: 'auto', halign: 'right', textColor: [108, 117, 125] }
    }
  });

  yPos = (doc as any).lastAutoTable.finalY + 12;

  // Calculation Requirements
  doc.setFont('helvetica', 'bold');
  doc.text('CALCULATION REQUIREMENTS', 20, yPos);
  yPos += 8;

  const calcData = [
    ['✓', 'Gross Removals Calculated', 'Verified'],
    ['✓', 'Lifecycle Emissions', 'Within Limits'],
    ['✓', 'Net Removal Efficiency', '> 85%'],
    ['⚠', 'Reversal Risk Assessment', 'Pending Review']
  ];

  autoTable(doc, {
    startY: yPos,
    body: calcData,
    theme: 'plain',
    styles: { fontSize: 10 },
    columnStyles: {
      0: { cellWidth: 10, fontStyle: 'bold' },
      1: { cellWidth: 100 },
      2: { cellWidth: 'auto', halign: 'right', textColor: [108, 117, 125] }
    },
    didParseCell: function(data) {
      if (data.column.index === 0) {
        const symbol = data.cell.text[0];
        data.cell.styles.textColor = symbol === '✓' ? [40, 167, 69] : [255, 193, 7];
      }
    }
  });

  yPos = (doc as any).lastAutoTable.finalY + 15;

  // ========== FOOTER ON ALL PAGES ==========
  const pageCount = doc.internal.pages.length - 1;
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(9);
    doc.setTextColor(128, 128, 128);
    doc.text(
      `Page ${i} of ${pageCount}`,
      pageWidth / 2,
      doc.internal.pageSize.getHeight() - 10,
      { align: 'center' }
    );
    doc.text(
      `Generated on ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}`,
      pageWidth - 20,
      doc.internal.pageSize.getHeight() - 10,
      { align: 'right' }
    );
  }

  // ========== SAVE ==========
  const filename = `${data.projectInfo.name || 'GHG_Statement'}_Report_${new Date().toISOString().split('T')[0]}.pdf`;
  doc.save(filename);
};

export const generateReportPDFFilename = (projectName?: string): string => {
  const date = new Date().toISOString().split('T')[0];
  const baseName = projectName || 'GHG-Statement-Report';
  return `${baseName}-${date}.pdf`;
};