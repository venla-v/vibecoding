# Gym Workout App – Requirements Document

Nov 16, 2026 · @v

## 1. Introduction

### 1.1 Purpose

This document describes what the gym workout app must do and the qualities it must have. It is the shared reference for the product owner, designers, developers and testers.

### 1.2 Scope

The app is a mobile application that lets gym-goers plan workouts, log sets during training, see their previous results and follow their progress over time. In scope for the first release:

- Creating and managing workout templates built from exercises
- Starting and logging workouts (from a template or empty)
- Storing training history and showing previous results during a workout
- Statistics and a progress prediction for lifted weights
- Optional user accounts and data storage

Out of scope for the first release: social features, coaching or personalised training plans, nutrition tracking, and wearable integrations (see section 6).

### 1.3 Definitions

| Term | Meaning |
| --- | --- |
| Exercise | A single gym movement, e.g. squat or bench press |
| Set | One round of an exercise, recorded as reps and weight |
| Rep | One repetition of a movement within a set |
| Workout template | A saved, reusable list of exercises created by the user |
| Workout session | One actual training occasion, with start time, end time and logged sets |
| Empty workout | A session started without a template; exercises are added on the go |
| Estimated 1RM | Estimated one-repetition maximum, calculated from weight and reps |

### 1.4 Requirement priorities

Requirements are tagged **Must** (required for first release), **Should** (important, can follow shortly after) or **Could** (nice to have).

## 2. Overall description

### 2.1 Product vision

A fast, simple training log that stays out of the way at the gym and helps users lift a little more each time. The core loop is: plan a workout, log it quickly between sets, see last time's numbers, and watch progress build up over weeks and months.

### 2.2 Users

| User type | Needs |
| --- | --- |
| Beginner | Easy setup, a ready exercise list, clear guidance on what to log |
| Regular gym-goer | Quick logging, previous results visible, reusable templates |
| Experienced lifter | Detailed history, progression tracking, reliable statistics |

All users share one role in the first release. An administrator role may be needed later for managing the shared exercise library.

### 2.3 Operating environment

- Smartphones running the latest versions of iOS and Android
- Used in short bursts between sets, often with one hand

### 2.4 Assumptions and constraints

- Users log their own data manually; the app does not detect exercises automatically.
- Weight units are kilograms by default, with pounds available as a setting.
- The progress prediction is an estimate based on past data, not training or medical advice.
- The app must comply with applicable data protection law (GDPR, as the team is EU-based).
- The iOS and Android versions are released at the same time.
- The app is free; there are no paid or premium features.

## 3. Functional requirements

### 3.1 Exercises and workout templates

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-1 | The app provides a built-in library with the 2–5 most popular exercises per muscle group, listed by name only (no instructions or images), searchable by name and filterable by muscle group. | Must |
| FR-2 | The user can add custom exercises to the library. | Must |
| FR-3 | The user can create a workout template by giving it a name and adding exercises from the library. | Must |
| FR-4 | The user can reorder, remove and add exercises in a template. | Must |
| FR-5 | The user can set a planned number of sets (and optionally target reps/weight) per exercise in a template. | Should |
| FR-6 | The user can edit, duplicate and delete templates. | Must |

### 3.2 Running a workout

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-7 | The user can start a workout from a saved template or as an empty workout. | Must |
| FR-8 | During a workout, the user can add, remove and reorder exercises, regardless of how it was started. | Must |
| FR-9 | For each exercise, the user can log sets with reps and weight, and edit or delete a logged set. | Must |
| FR-10 | The user can mark a set as completed. | Must |
| FR-11 | The app records the workout's start time, end time and duration automatically. | Must |
| FR-12 | The user can finish a workout, which saves it to history, or discard it. | Must |
| FR-13 | An unfinished workout is kept if the app is closed or the phone restarts, and can be resumed. | Must |
| FR-14 | The user can save a workout started empty as a new template. | Should |
| FR-15 | The app offers an optional rest timer between sets. | Could |
| FR-16 | The user can add a short note to a workout or exercise. | Could |

### 3.3 History and previous results

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-17 | The app stores every finished workout with its exercises, sets, reps, weights and duration. | Must |
| FR-18 | When an exercise is added to a workout, the app shows the sets, reps and weights from the last time the user did that exercise. | Must |
| FR-19 | Previous values are used to pre-fill the new sets, so the user only adjusts what changed. | Must |
| FR-20 | The app highlights when the user beats a previous best (e.g. heaviest weight or most reps). | Could |
| FR-21 | The user can browse past workouts and view, edit or delete them. | Must |
| FR-22 | The user can view the full history of a single exercise. | Should |

### 3.4 Statistics and progress prediction

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-23 | The app shows the number of workouts over a selectable period (e.g. week, month, year). | Must |
| FR-24 | The app shows workout durations over time. | Must |
| FR-25 | The app shows total sets and reps over time, overall and per exercise. | Must |
| FR-26 | The user can log their bodyweight with a date, and the app shows it as a graph over time. | Must |
| FR-27 | The app shows weight progress per exercise over time as both top-set weight and estimated 1RM. | Must |
| FR-28 | The app shows a prediction graph that projects future weight progress for a chosen exercise, based on past results, for both estimated 1RM and top-set weight. | Must |
| FR-29 | The prediction is clearly marked as an estimate and is shown only when there is enough data for it to be meaningful. | Must |
| FR-30 | The user can choose the time range shown in graphs (e.g. week, month, 6 months, year, all time). | Must |

### 3.5 Account and settings

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-31 | The app can be used without an account, with data stored only on the device. The user can optionally create an account and sign in and out to back up and sync their data. | Must |
| FR-32 | The user can reset a forgotten password. | Must |
| FR-33 | The user can choose weight units (kg / lb). | Must |
| FR-34 | The user can export their data in a common format (e.g. CSV). | Should |
| FR-35 | The user can delete their account and all associated data. | Must |

## 4. Non-functional requirements

### 4.1 Usability

- **NFR-1** Logging a set (reps + weight) takes no more than a few taps from the active workout screen.
- **NFR-2** Key controls are large enough to use one-handed, with clear contrast for use in bright or dim gyms.
- **NFR-3** A new user can create a template and start a workout without instructions.
- **NFR-4** The interface follows platform conventions (iOS and Android) and supports light and dark mode.
- **NFR-5** Destructive actions (deleting a workout, discarding a session) ask for confirmation or can be undone.
- **NFR-6** The app meets common accessibility guidelines (e.g. WCAG 2.1 AA): screen reader support, scalable text, no meaning carried by colour alone.
- **NFR-7** The app is available in English at launch, and its text is structured so other languages can be added.

### 4.2 Performance

- **NFR-8** The app opens to a usable state within a few seconds on a mid-range phone.
- **NFR-9** Logging a set and moving between screens feel instant, with no noticeable delay.
- **NFR-10** Statistics and graphs load quickly even with several years of training history.
- **NFR-11** Battery and data use during a workout are low.

### 4.3 Availability and reliability

- **NFR-12** All core workout features work fully offline; data syncs automatically when a connection is available.
- **NFR-13** No logged data is lost if the app crashes, is closed or the phone runs out of battery mid-workout.
- **NFR-14** Sync conflicts (e.g. edits on two devices) are resolved predictably without silently losing data.
- **NFR-15** Server-side data is backed up regularly and can be restored.
- **NFR-16** Backend services target high availability, with planned maintenance communicated in advance.

### 4.4 Security

- **NFR-17** All communication between the app and backend is encrypted (TLS).
- **NFR-18** User data is encrypted at rest on the server.
- **NFR-19** Passwords are never stored in plain text; a proven authentication solution is used.
- **NFR-20** Sign-in with platform accounts (Apple, Google) is supported as an alternative to email and password.
- **NFR-21** Users can only access their own data; every backend request is authorised.
- **NFR-22** Sessions expire after a period of inactivity and can be revoked (e.g. on password change).
- **NFR-23** Dependencies are kept up to date and the app is checked for common vulnerabilities (e.g. OWASP Mobile Top 10) before release.

### 4.5 Privacy and legal

- **NFR-24** The app complies with GDPR: clear privacy policy, lawful basis for processing, and support for access, export and deletion requests.
- **NFR-25** Bodyweight and training data are treated as personal (potentially health-related) data and collected only for the app's purpose.
- **NFR-26** Analytics and crash reporting do not include personally identifiable training data and require consent where the law requires it.
- **NFR-27** Data is stored in the EU or in a location that meets GDPR transfer rules.
- **NFR-28** The app meets App Store and Google Play publishing guidelines.

### 4.6 Compatibility

- **NFR-29** The app supports iOS and Android phones running the latest OS versions.
- **NFR-30** The layout adapts to different screen sizes and orientations (portrait as primary).
- **NFR-31** A signed-in user's data is available on any device they sign in on.

### 4.7 Maintainability and scalability

- **NFR-32** The code is modular and covered by automated tests for core logic (logging, history, statistics, prediction).
- **NFR-33** The exercise library and prediction logic can be updated without major rework.
- **NFR-34** The backend can scale with the number of users without changes to the app.
- **NFR-35** Errors and crashes are logged and monitored so problems can be found and fixed quickly.

## 5. Technical requirements

### 5.1 Architecture

- **TR-1** The system consists of a mobile app (iOS and Android) and a backend service with a database and an API.
- **TR-2** A cross-platform framework or native apps may be used; the choice is based on skills and cost.
- **TR-3** The app keeps a local database on the device so it works offline, and syncs with the backend in the background.
- **TR-4** The backend may be a managed platform (backend-as-a-service) or a custom API; it must meet the security and privacy requirements in section 4.
- **TR-5** Statistics are calculated from stored workout data; the prediction may be computed on the device or on the server.

### 5.2 Progress prediction

- **TR-6** The first version uses a simple, explainable method, such as a trend line fitted to both the user's estimated 1RM and top-set weight over time.
- **TR-7** The prediction requires a minimum amount of history (e.g. several sessions of the exercise over a few weeks) before it is shown.
- **TR-8** The method can be replaced with a more advanced model later without changing the user interface.

### 5.3 Data

The main data the system stores:

| Data | Contents |
| --- | --- |
| User | Account details, settings (units, preferences) |
| Exercise | Name, muscle group, equipment, built-in or custom |
| Workout template | Name, ordered list of exercises, planned sets |
| Workout session | Date, start and end time, notes, template used (if any) |
| Set | Exercise, order, reps, weight, completed flag |
| Bodyweight entry | Date, weight |

- **TR-9** Data is retained while the account is active and deleted when the user deletes their account.
- **TR-10** Deleting a template does not delete past workouts that were based on it.

### 5.4 Development and release

- **TR-11** Source code has automated builds and tests.
- **TR-12** Separate environments exist for development, testing and production.
- **TR-13** The app is distributed through the Apple App Store and Google Play, with beta testing before public release.

## 6. Future considerations

Possible features after the first release:

- Sharing workouts or templates with friends
- Integration with Apple Health and Google Health Connect (e.g. bodyweight sync)
- Smartwatch companion app for logging sets
- Supersets, drop sets and other advanced set types
- Cardio and time-based exercises
- Progression suggestions (e.g. "try +2.5 kg today")
- Body measurements and progress photos

## 7. Acceptance criteria

The first release is accepted when:

1. All **Must** requirements are implemented and verified by testing.
2. A test user can create a template, complete a workout offline, and see the results in history and statistics after syncing.
3. Previous results are shown correctly when repeating an exercise.
4. No critical or high-severity bugs or security issues remain open.
5. Usability testing with a small group of real gym-goers shows they can log a workout without help.
6. The privacy policy is published and data export and deletion work end to end.
