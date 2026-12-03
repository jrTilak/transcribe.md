# transcribe.md

## Purpose and delivery

Build a desktop Chromium and Firefox extension that exports the captions YouTube makes available to a viewer. Use WXT, Bun, TypeScript and React. Process selections locally and contact YouTube directly. Use functional tests for the data and export workflows.

## Opening an export

The toolbar popup accepts a YouTube video or playlist URL from any tab. On a supported YouTube page it loads the current source automatically. A YouTube page context-menu command opens the same interface. A watch URL with a playlist additionally offers the playlist as a source. Invalid URLs and unavailable sources show actionable feedback.

## Choosing content

A single video is selected automatically. A playlist lists videos in source order, including subsequent pages of results. Select all, clear all or toggle individual entries. Download one combined file or one file per selected video. Preserve the source order in both modes.

Offer Markdown and plain text. Title, description, canonical video link and transcript are independently optional and enabled initially. Require at least one field and one video. Use UTF-8 throughout and filesystem-safe names.

## Captions

Use existing manual and auto-generated caption tracks when accessible. Prefer English, including regional English, and prefer manual captions within the preferred language. Fall back to an available language. Let users select multiple tracks and identify their language and automatic origin in the output. Apply the default independently per video in a playlist and allow per-video overrides. Metadata-only exports work for videos without captions.

## Interaction and recovery

Use a compact, keyboard-accessible popup with labeled controls, visible selection counts and loading feedback. A persistent export view shows progress through large selections. Report unavailable videos, missing tracks and download errors individually. Keep successful output when another item fails and clearly identify partial exports.

## Acceptance

Exercise URL recognition, video and playlist resolution, pagination, language selection, automatic tracks, independent fields, both formats, both playlist layouts, safe filenames, partial failures and download dispatch with functional tests. Type-check and produce installable Chromium and Firefox builds. Distinguish live verification from fixture-based checks.
