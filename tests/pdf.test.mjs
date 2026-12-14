import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pdfToText } from '../dist/pdf.js';
import { samplePdf } from './sample-pdf.mjs';

test('PDF text extraction works without a native graphics dependency', async () => {
  assert.match(await pdfToText(samplePdf()), /Portal package check/);
});
