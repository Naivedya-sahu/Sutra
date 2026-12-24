# Academics

Read this page when a course, topic, attempt, review or grade is not showing what you expect.

## Courses

Create a course by typing its name and pressing Enter (quick path), or through advanced setup (sets teaching mode, grading policy text, and other course frontmatter). Each course is its own folder under `70 Knowledge/Course Lectures/<Course>/` with a course index note (`<Course>/<Course>.md`). Course names are unique paths; switching between courses mid-form never lets an old course's topic leak into the new one.

**Syllabus** is a reserved topic name for the course index itself — you cannot create a topic literally called "Syllabus"; add the supplied syllabus PDF and a personal outline alongside it instead. Editing your outline note never touches the supplied snapshot.

## Topics

A topic is one note per course (`<Course>/<Topic>.md`), created with:

```
---
course: "<Course>"
tags:
  - study/topic
---
## Introduction

## Subtopics

## Practice

## Tasks / Research / Inference
```

Lines under `## Tasks` in a course's notes are read as that course's tasks and feed Routine the same way any other task does. Hiding or showing the coverage timeline never deletes history — it only changes what is displayed.

## Lectures

**Record lecture** (only shown when the course's teaching mode is not "Off") logs a session: date, teaching mode (Online/Offline, or both if the course is "Mixed"), your attendance (Not recorded / Attended / Missed / Partial), title, topic spans and a source link. Coverage is read separately from attendance — recording a lecture does not by itself mark a topic covered; coverage comes from what spans you wrote.

## Attempts

**Practice · dated attempt** records one problem-solving attempt: pick an existing problem (for a retry) or start a new one, the source, an optional cited concept, your answer, work mode (Attempted / Assisted / Independent), whether you checked it against a solution, your confidence, and any reflection. Every retry appends a new `## Attempt · <timestamp>` block to the same problem note — nothing overwrites an earlier attempt, and your answer text is stored as quoted body text, never folded into frontmatter metadata.

If the course has reviews turned on (`reviews: true` in its frontmatter), the attempt form offers an optional review date; this writes one task line tagged `#sutra-review`, scheduled (`⏳`) for that date — no review date is assigned automatically just because an attempt was Assisted or Missed.

## Reviews

Requesting a review on the same problem a second time is independent of the first: Sutra does not merge or reject a duplicate request, but completing a review and requesting another creates a fresh, separate task — only one review task for a given request is open in Today at a time, driven by the single `#sutra-review` task that exists for it.

## Grades

**Assessments and grading policy** keeps every assessment (Assignment / Lab / Quiz / Exam / Project / Other) as its own note with a `score`, `maximum` and optional `weight`:

- A blank score means **ungraded** (not zero); `0` is an earned zero. These are tracked separately so a pending assessment never silently counts as a failing one.
- Score cannot exceed maximum; maximum must be positive; weight must be 0–100. Invalid values (negative, more than four decimal places, a weight above 100) are rejected before saving.
- Two calculation previews are available: **Weighted preview** (`Σ (marks ÷ maximum × weight)`) and **Total points preview** (`Σ marks ÷ Σ maximum × 100`); the default view just lists recorded marks as entered. Grading policy text itself is free-form — Sutra shows it as a hint, not something it enforces.

## Semester / GPA

**Semester and GPA** (also reachable from Continuity's period tools) takes selected courses on one points scale (not percentages), computes a credit-weighted GPA with a low–high range for courses still pending a grade, and an optional "needed average on remaining credits" toward a target GPA. Saving writes a new, timestamped Reflect note each time — loading a previous semester snapshot only refills the form, it never overwrites the saved note.
