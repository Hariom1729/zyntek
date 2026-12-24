import { addPageNumbers, rotatePdf, watermarkPdf } from './edit';
import { compressPdf, type CompressionPreset } from './optimize';
import { mergePdfs } from './organize';
import { pdfToPdfA } from './convert-from';
import { protectPdf } from './security';
import { formatByteSize, stripExt, type PdfToolResult, type ProgressReporter } from './runtime';

export type WorkflowStep =
  | { id: string; kind: 'rotate'; angle: 90 | 180 | 270 }
  | { id: string; kind: 'page-numbers'; position: 'bottom-center' | 'bottom-right' | 'top-right'; skipFirstPage: boolean }
  | { id: string; kind: 'watermark'; text: string; opacity: number; tiled: boolean }
  | { id: string; kind: 'compress'; preset: CompressionPreset }
  | { id: string; kind: 'pdfa'; conformance: '1b' | '2b' }
  | { id: string; kind: 'protect'; userPassword: string };

export async function runPdfWorkflowPipeline(
  inputs: Array<{ name: string; bytes: Uint8Array }>,
  steps: WorkflowStep[],
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  if (!inputs.length) throw new Error('Upload at least 1 PDF to run a workflow.');
  if (!steps.length) throw new Error('Add at least 1 workflow step.');

  const originalBytes = inputs.reduce((sum, f) => sum + f.bytes.byteLength, 0);
  let current: PdfToolResult;

  if (inputs.length > 1) {
    onProgress?.(5, `Merging ${inputs.length} input PDFs…`);
    current = await mergePdfs(inputs);
  } else {
    current = {
      bytes: new Uint8Array(inputs[0].bytes),
      filename: inputs[0].name,
      mimeType: 'application/pdf',
      summary: 'Initial input loaded.',
      originalBytes,
      canChainToPdf: true,
    };
  }

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const basePct = 10 + Math.round((i / steps.length) * 85);
    const stepInput = { name: current.filename, bytes: current.bytes };

    if (step.kind === 'rotate') {
      onProgress?.(basePct, `Step ${i + 1}: Rotating ${step.angle}°…`);
      current = await rotatePdf(stepInput, { allAngle: step.angle });
    } else if (step.kind === 'page-numbers') {
      onProgress?.(basePct, `Step ${i + 1}: Stamping page numbers…`);
      current = await addPageNumbers(stepInput, {
        position: step.position,
        skipFirstPage: step.skipFirstPage,
      });
    } else if (step.kind === 'watermark') {
      onProgress?.(basePct, `Step ${i + 1}: Applying watermark…`);
      current = await watermarkPdf(stepInput, {
        text: step.text || 'CONFIDENTIAL',
        opacity: step.opacity,
        tiled: step.tiled,
      });
    } else if (step.kind === 'compress') {
      onProgress?.(basePct, `Step ${i + 1}: Compressing (${step.preset})…`);
      current = await compressPdf(stepInput, step.preset);
    } else if (step.kind === 'pdfa') {
      onProgress?.(basePct, `Step ${i + 1}: Converting to PDF/A-${step.conformance}…`);
      current = await pdfToPdfA(stepInput, step.conformance);
    } else if (step.kind === 'protect') {
      onProgress?.(basePct, `Step ${i + 1}: Encrypting with password…`);
      current = await protectPdf(stepInput, { userPassword: step.userPassword });
    }
  }

  onProgress?.(98, 'Workflow complete.');
  return {
    ...current,
    filename: `${stripExt(inputs[0].name)}-workflow.pdf`,
    originalBytes,
    summary: `Executed ${steps.length}-step in-memory pipeline cleanly (${formatByteSize(originalBytes)} -> ${formatByteSize(current.bytes.byteLength)}).`,
    canChainToPdf: true,
  };
}
