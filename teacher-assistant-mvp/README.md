# SEM Teacher Assistant

This folder contains two separate prototypes:

- `index.html` — the original fixed-field, browser-local lesson planner.
- `template-builder.html` — an early Bring-Your-Own Lesson-Plan Format builder.

## Try the template builder

Open `template-builder.html` in a modern browser, select a TXT, Markdown or CSV template, confirm permission to use it, and choose **Read and detect sections**. Review and edit the detected fields, then confirm the structure and complete the generated form.

You can also choose **Try sample format** to explore the flow without preparing a file.

## Current limits

- The template builder currently parses only TXT, Markdown and CSV files up to 1 MB.
- It detects headings, simple bullet labels and labels ending with a colon; CSV uses the first row as field labels.
- Detection is heuristic. Review and correct every field before confirming.
- The review step shows a temporary preview of the uploaded text; the preview is cleared when the structure is confirmed, and the original text is not saved in the template record.
- It saves template structure and plans in the current browser's local storage only.
- JSON export is available; it is not an export back into the original DOCX/PDF/XLSX layout.
- DOCX, PDF, XLSX/XLS, PPTX, ODT, scanned-image OCR, cloud sync, organization libraries, sharing, authentication and server-side file scanning are not implemented.
- Do not upload confidential school documents or identifiable student information into this prototype.

## How to preview

The GitHub file view displays source code, not the running application. To run it, download the file and open it in a browser, or serve the repository folder using a local/static web server. No production deployment has been made.

## Product principle

SEM adapts to the teacher's or school's confirmed format. It does not silently replace official sections, impose a teaching method, or change existing lesson plans when a template is revised.
