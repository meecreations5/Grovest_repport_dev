// Pure client-side eligibility; the server independently rechecks all warnings.
export const isUploadReady=file=>file.status==='Preview ready'&&!!file.preview?.previewId&&!file.preview?.validation?.errorCount&&(!file.preview?.validation?.warningCount||file.reviewed===true);
