# **ClinicQ**

## **Clinic Queue & Appointment Management System**

**Software Requirements Specification | v4.0 | Final Year Project**

---

## **Technology Stack Overview**

| **Component** | **Technology** |
|---|---|
| **Mobile App** | Flutter + Dart |
| **Web Dashboard** | React.js |
| **Backend / API** | Next.js |
| **Database** | Supabase PostgreSQL |
| **Authentication** | Supabase Auth |
| **File Storage** | Supabase Storage |
| **Real-Time Communication** | Node.js + Express.js + WebSocket |
| **Push Notifications** | Firebase Cloud Messaging (FCM) |

---

# **1. Project Overview**

ClinicQ is a digital queue and appointment management system for outpatient clinics. Patients use a mobile application to discover clinics, browse doctors by specialisation, book appointment tokens, and track their live queue position in real time. Receptionists use a separate web dashboard to configure the clinic, manage doctor rosters, operate live queues, handle walk-in patients, and manage patient bookings.

The system uses **Next.js as the primary backend and API layer**. Both the mobile application and web dashboard communicate with the backend through secure HTTP APIs.

ClinicQ uses **Supabase PostgreSQL** as its primary relational database. Supabase provides the PostgreSQL database infrastructure, while **Supabase Auth** handles user registration, login, email verification, session management, password management, and authentication tokens.

ClinicQ also uses **Supabase Storage** for storing clinic logos, doctor profile images, and other supported application files.

Real-time queue synchronization and tracking are implemented using a **custom WebSocket server built with Node.js and Express.js**. The WebSocket server maintains persistent client connections and broadcasts queue state changes to the appropriate patients and receptionists.

Firebase Cloud Messaging (FCM) may be used for push notifications when the mobile application is inactive or running in the background.

All core business rules — including appointment validation, token assignment, queue management, ETA calculation, authorization, and data validation — are enforced on the backend.

This document follows IEEE 830-1998 conventions and describes the functional and non-functional requirements, system architecture, data flow, use cases, and technology stack for ClinicQ v4.0.

---

# **2. User Roles**

| **Role** | **Interface** | **Authentication** | **Responsibilities** |
|---|---|---|---|
| **Patient** | Flutter Mobile App | Supabase Auth | Browse clinics and doctors; book and track tokens; cancel appointments; view history; submit ratings. |
| **Receptionist** | React.js Web Dashboard | Supabase Auth | Configure clinic; manage doctors; control live queues; issue walk-in tokens; manage bookings; monitor statistics. |

Supabase Auth is the single authentication mechanism for all application users.

User roles are associated with authenticated user accounts and are enforced by the backend before protected operations are executed.

---

# **3. System Flow**

## **3.1 End-to-End Workflow**

The following steps describe the complete lifecycle of a patient encounter within ClinicQ.

### **1. User Registration and Authentication**

Patients and receptionists create accounts through the application's authentication interface.

Supabase Auth handles:

- Account registration
- Login
- Email verification
- Password management
- Session management
- Access token generation
- Authentication state

No Clerk or separate authentication provider is used.

### **2. Clinic Onboarding**

After authentication, a receptionist creates and configures a clinic profile containing:

- Clinic name
- Clinic type
- Address
- Contact information
- Operating hours
- Clinic logo
- Other supported clinic settings

The clinic profile is associated with the authenticated receptionist account.

### **3. Doctor Management**

The receptionist adds doctors and configures:

- Name
- Specialisation
- Consultation fee
- Average consultation duration
- Biography
- Weekly schedule
- Daily token capacity
- Active/inactive status

Doctor profile images can be uploaded to Supabase Storage.

### **4. Queue Creation**

At the beginning of an operating day, the system creates or activates a queue for each active doctor.

The queue contains an ordered collection of appointment and walk-in tokens.

### **5. Appointment Booking**

A patient selects:

1. Clinic
2. Doctor
3. Available appointment slot

The Next.js backend validates the request and performs the required PostgreSQL operations to create the appointment and assign a token.

Database operations that require atomicity are performed using PostgreSQL transactional mechanisms.

### **6. Token Generation**

The backend assigns the next valid token number for the selected doctor and queue.

The response contains:

- Token number
- Appointment information
- Queue status
- Estimated waiting time
- Number of patients ahead

### **7. Real-Time Queue Tracking**

The patient application establishes a persistent WebSocket connection with the custom Node.js/Express WebSocket server.

The receptionist dashboard also maintains a WebSocket connection for real-time queue monitoring.

When a queue event occurs, the WebSocket server broadcasts the updated queue state to the relevant connected clients.

Examples include:

- Next token
- Token skipped
- Token completed
- Queue paused
- Queue resumed
- Doctor unavailable
- ETA changes
- Patient approaching turn

### **8. Queue Processing**

The receptionist operates the queue from the web dashboard.

Available actions include:

- Start Queue
- Next Token
- Skip Token
- Pause Queue
- Resume Queue
- Mark Doctor Unavailable

Every queue action is validated by the backend before the database state is changed.

After a successful queue operation, the WebSocket server broadcasts the updated state.

### **9. Push Notifications**

When appropriate, FCM can send push notifications to mobile devices, particularly when the application is inactive or in the background.

WebSocket communication remains responsible for real-time synchronization while the application is actively connected.

### **10. Appointment Completion**

When a patient is served, the token is marked as completed.

Historical appointment and queue information is retained for reporting and analytics.

### **11. Post-Visit Rating**

After an appointment is completed, the patient can submit:

- Star rating from 1–5
- Optional written review

The rating is associated with the doctor and completed appointment.

---

# **3.2 Textual Flow Diagram**

```text
                    RECEPTIONIST
                  React Web Dashboard
                         |
                         |
                    HTTPS / REST
                         |
                         v
              +----------------------+
              |      NEXT.JS         |
              |    Backend / API     |
              +----------------------+
                  |              |
                  |              |
                  v              v
        +----------------+   +------------------+
        |    Supabase    |   |   Application    |
        |      Auth      |   | Business Logic   |
        +----------------+   +------------------+
                  |
                  v
        +----------------------+
        | Supabase PostgreSQL  |
        |      Database        |
        +----------------------+
                  |
                  v
        +----------------------+
        |  Supabase Storage    |
        | Images / Files       |
        +----------------------+


                    PATIENT
                 Flutter App
                     |
          +----------+----------+
          |                     |
       HTTPS                  WebSocket
          |                     |
          v                     v
     NEXT.JS API       NODE.JS + EXPRESS
                            WebSocket
                              Server
                                |
                                |
                                v
                       Real-Time Queue
                          Broadcasting


              Firebase Cloud Messaging
                       (FCM)
                          |
                          v
                    Flutter Device
                 Background Push Alerts
```

### **Data Stores**

**Primary Database:** Supabase PostgreSQL

**Authentication:** Supabase Auth

**File Storage:** Supabase Storage

**Real-Time Queue Transport:** Node.js + Express + WebSocket

**Push Notifications:** Firebase Cloud Messaging

---

# **4. System Architecture**

## **4.1 High-Level Overview**

ClinicQ follows a multi-component client-server architecture.

The mobile application and web dashboard communicate with the **Next.js backend** through HTTPS APIs.

The Next.js backend handles:

- API routing
- Authentication validation
- Authorization
- Business logic
- Appointment management
- Token generation
- Queue operations
- Data validation
- Database operations
- File upload coordination
- Notification triggering

Supabase provides the core backend infrastructure for:

- PostgreSQL database
- Authentication
- File storage

A separate **Node.js + Express WebSocket server** provides real-time communication.

The WebSocket server is responsible for:

- Maintaining persistent connections
- Identifying connected users
- Managing queue-related connections
- Broadcasting queue events
- Synchronizing queue state
- Delivering real-time updates to patients and receptionists

---

## **4.2 System Components**

| **Component** | **Technology** | **Purpose** |
|---|---|---|
| **Flutter App** | Flutter + Dart | Patient interface. Authentication, clinic browsing, booking, queue tracking, history, ratings. |
| **Web Dashboard** | React.js | Receptionist interface. Clinic configuration, doctor management, queue management, analytics. |
| **Backend API** | Next.js | Main application backend and REST API. Business logic, validation, authorization, appointments and queue operations. |
| **Authentication** | Supabase Auth | Registration, login, email verification, sessions, password management and authentication tokens. |
| **Database** | Supabase PostgreSQL | Persistent relational data storage. |
| **File Storage** | Supabase Storage | Clinic logos, doctor images and supported files. |
| **WebSocket Server** | Node.js + Express.js + WebSocket | Real-time queue synchronization and tracking. |
| **Push Notifications** | Firebase Cloud Messaging | Background/inactive mobile notifications. |

---

# **4.3 PostgreSQL Database**

ClinicQ uses **Supabase PostgreSQL** as the primary database.

The relational structure is designed around clinics, doctors, users, appointments, tokens, queues, and ratings.

Suggested core tables include:

| **Table** | **Key Fields** |
|---|---|
| **profiles** | id, name, email, phone, role |
| **clinics** | id, name, type, address, hours, logo_url, owner_id |
| **doctors** | id, clinic_id, name, specialization, fee, avg_duration, schedule, token_cap, is_active |
| **tokens** | id, clinic_id, doctor_id, patient_id, token_number, appointment_time, status, eta |
| **queues** | id, doctor_id, clinic_id, date, status, current_token_id |
| **ratings** | id, doctor_id, patient_id, token_id, stars, review |

Additional supporting tables may be introduced during implementation where required by the final database design.

---

# **4.4 Supabase Authentication**

Supabase Auth is responsible for the complete authentication lifecycle.

The system does not use Clerk.

Authentication responsibilities include:

- User registration
- User login
- Email verification
- Password reset
- Session management
- Access token generation
- Refresh token management
- Authentication state
- Logout

The application backend validates authenticated user sessions/tokens before allowing protected operations.

User authorization is handled separately from authentication.

Authentication answers:

> **Who is the user?**

Authorization answers:

> **What is this user allowed to do?**

---

# **4.5 Supabase Storage**

Supabase Storage is used for application files.

Potential stored assets include:

- Clinic logos
- Doctor profile images
- Other approved application files

The database stores the relevant file path or URL/reference rather than storing binary files directly inside PostgreSQL records.

Access to protected files must follow the application's authorization requirements.

---

# **4.6 Request Lifecycle**

Every protected API request follows the following processing chain:

1. Client sends HTTPS request.
2. Authentication credentials/session token are provided.
3. Next.js validates the authenticated user.
4. Authorization rules determine whether the user can perform the requested operation.
5. Ownership rules verify clinic-level access where applicable.
6. Request data is validated.
7. Business logic is executed.
8. PostgreSQL data is read or modified.
9. If the operation changes queue state, a real-time event is generated.
10. WebSocket server broadcasts the relevant event.
11. FCM notification may be triggered where appropriate.
12. Response is returned to the client.

---

# **5. Module 1 — Admin / Receptionist Web Dashboard**

The receptionist portal is a React.js web application authenticated through Supabase Auth.

The dashboard communicates with the Next.js backend through HTTPS APIs and maintains a WebSocket connection for real-time queue synchronization.

---

## **5.1 Authentication & Onboarding**

- Receptionist registers through the application.
- Supabase Auth handles account creation.
- Email verification can be required before dashboard access.
- Receptionist logs in using Supabase Auth.
- Authenticated user information is associated with a receptionist profile.
- Receptionist creates or accesses the clinic associated with the account.
- Each receptionist account is associated with the appropriate clinic according to the application's authorization model.

---

## **5.2 Clinic Profile Management**

The receptionist can:

- Create clinic profile.
- Edit clinic name.
- Edit clinic address.
- Edit operating hours.
- Edit contact information.
- Upload/update clinic logo.
- Toggle clinic active/inactive status.
- Configure appointment approval mode.

Clinic logos are stored using Supabase Storage.

---

## **5.3 Doctor Management**

The receptionist can:

- Add doctors.
- Edit doctor information.
- Upload doctor profile image.
- Set doctor specialisation.
- Set consultation fee.
- Set average consultation duration.
- Add biography.
- Configure weekly schedule.
- Set daily token capacity.
- Activate/deactivate doctors.
- Temporarily mark doctors unavailable.

Deactivated doctors remain in the database so that historical appointments, tokens and ratings are preserved.

---

# **5.4 Dashboard & Analytics**

The dashboard provides relevant clinic statistics, including:

- Total active doctors.
- Total patients served today.
- Total appointments.
- Daily token statistics.
- Monthly token statistics.
- Average waiting time.
- Doctor-specific queue statistics.
- Optional revenue statistics where consultation fees are recorded.

---

# **5.5 Queue Management**

Each doctor has an independently managed queue.

The dashboard displays:

- Current token.
- Patient token number.
- Ordered queue.
- Tokens remaining.
- Patients ahead.
- Estimated waiting time.
- Doctor availability.
- Queue status.

### **Queue Actions**

| **Action** | **Purpose** |
|---|---|
| **Start Queue** | Opens and activates the doctor's queue. |
| **Next Token** | Completes the current token and activates the next eligible token. |
| **Skip Token** | Marks the selected token as skipped. |
| **Pause Queue** | Temporarily stops queue advancement. |
| **Resume Queue** | Restarts queue processing. |
| **Mark Unavailable** | Temporarily marks the doctor as unavailable. |

After each queue operation:

1. Next.js validates the operation.
2. PostgreSQL state is updated.
3. Queue state is recalculated.
4. Real-time event is emitted.
5. WebSocket server broadcasts the updated state.
6. Connected patients and dashboard clients update their interfaces.

---

# **5.6 Walk-In Patient Handling**

Receptionists can issue tokens to walk-in patients without requiring a patient application account.

The receptionist:

1. Selects a doctor.
2. Selects **Issue Walk-In Token**.
3. Backend validates the queue.
4. PostgreSQL assigns the next valid token number.
5. Walk-in token is created.
6. Queue state is updated.
7. WebSocket event is broadcast.
8. Dashboard immediately displays the new token.

The token does not require a registered patient account.

---

# **6. Module 2 — Patient Mobile Application**

The patient-facing application is built using Flutter and Dart.

The mobile application communicates with the Next.js backend through HTTPS and connects to the Node.js/Express WebSocket server for real-time queue updates.

The application does not directly access the database.

---

# **6.1 Authentication**

Supabase Auth provides:

- Patient registration.
- Login.
- Email verification.
- Password reset.
- Session management.
- Logout.
- Authentication token handling.

The application does not use Clerk.

---

# **6.2 Clinic Browsing**

Patients can:

- View registered clinics.
- Search clinics by name.
- Filter clinics by type.
- View clinic details.
- View address.
- View operating hours.
- View contact information.
- View clinic logo.

---

# **6.3 Doctor Listing & Profiles**

Patients can:

- View doctors associated with a clinic.
- Filter/group doctors by specialisation.
- View doctor name.
- View specialisation.
- View consultation fee.
- View average consultation duration.
- View biography.
- View profile image.
- View aggregate rating.

Only active doctors are displayed as available for booking.

---

# **6.4 Appointment Booking**

The patient:

1. Selects a clinic.
2. Selects a doctor.
3. Views available appointment options.
4. Selects an appointment.
5. Submits booking request.
6. Next.js validates the request.
7. PostgreSQL verifies availability and creates the appointment/token.
8. Token number and ETA are returned.
9. Patient sees the booking confirmation.

Where manual approval is enabled, the booking may initially have a **Pending** status.

---

# **6.5 Real-Time Queue Tracking**

The patient application establishes a persistent WebSocket connection with the Node.js/Express WebSocket server.

The active queue screen displays:

- Current token.
- Patient's token.
- Patients ahead.
- Estimated waiting time.
- Queue status.
- Doctor availability.

When queue state changes, the WebSocket server sends the appropriate event to connected clients.

Examples:

```text
QUEUE_STARTED
TOKEN_CALLED
TOKEN_COMPLETED
TOKEN_SKIPPED
QUEUE_PAUSED
QUEUE_RESUMED
DOCTOR_UNAVAILABLE
ETA_UPDATED
QUEUE_COMPLETED
```

The Flutter application updates the queue interface based on these events.

---

# **6.6 Token Cancellation**

Patients may cancel eligible tokens before they are called.

The backend:

1. Validates token ownership.
2. Checks whether cancellation is permitted.
3. Updates the token status.
4. Recalculates affected queue information.
5. Emits a queue update through WebSocket.
6. Optionally sends FCM notifications where required.

---

# **6.7 Appointment History**

Patients can view:

- Upcoming appointments.
- Active tokens.
- Completed appointments.
- Cancelled appointments.
- Skipped appointments.
- Pending bookings.

Possible statuses include:

- Pending
- Approved
- In Queue
- In Progress
- Completed
- Skipped
- Cancelled

---

# **6.8 Ratings & Reviews**

After an appointment is completed:

- Patient can submit a 1–5 star rating.
- Patient can optionally submit a written review.
- Rating is associated with the doctor and appointment.
- Aggregate rating can be recalculated after submission.

---

# **6.9 Profile Management**

Patients can:

- View profile information.
- Update name.
- Update phone number where supported.
- Manage supported profile information.
- Manage notification preferences.

Authentication credentials remain managed through Supabase Auth.

---

# **7. Backend & API Overview**

Next.js is the primary backend framework for ClinicQ.

The Next.js backend provides the application API and contains the core business logic.

### **Primary Responsibilities**

- Authentication validation.
- Authorization.
- User/profile management.
- Clinic management.
- Doctor management.
- Appointment management.
- Token generation.
- Queue management.
- ETA calculation.
- Rating management.
- Database operations.
- File storage integration.
- Notification triggering.

---

## **7.1 API Route Groups**

| **Route Group** | **Base Path** | **Purpose** |
|---|---|---|
| **Authentication/Profile** | `/api/auth` | Authentication-related profile and user operations. |
| **Clinics** | `/api/clinics` | Clinic creation, retrieval and updates. |
| **Doctors** | `/api/doctors` | Doctor CRUD and availability management. |
| **Tokens** | `/api/tokens` | Appointment tokens, cancellation and walk-ins. |
| **Queue** | `/api/queue` | Queue start, pause, resume, next and other queue operations. |
| **Ratings** | `/api/ratings` | Patient ratings and reviews. |
| **Files** | `/api/files` | File upload/reference operations where required. |

The exact API route structure may be adjusted during implementation.

---

# **7.2 WebSocket Server**

The WebSocket layer is implemented separately using:

**Node.js + Express.js + WebSocket**

Its primary purpose is real-time queue synchronization.

The WebSocket server is responsible for:

- Accepting WebSocket connections.
- Authenticating connections where required.
- Associating connections with users.
- Associating users with relevant clinics/queues.
- Managing connection lifecycle.
- Broadcasting queue events.
- Sending targeted events.
- Handling reconnects.
- Removing disconnected clients.
- Maintaining real-time queue communication.

The WebSocket server does **not** replace the Next.js backend.

The Next.js backend remains responsible for authoritative business operations and database mutations.

The WebSocket server is responsible primarily for **real-time event delivery and synchronization**.

---

# **7.3 WebSocket Event Flow**

Example:

```text
Receptionist clicks "Next Token"
            |
            v
       Next.js API
            |
            v
   Validate receptionist
            |
            v
   Update PostgreSQL
            |
            v
   Calculate new queue state
            |
            v
   Emit queue event
            |
            v
 Node.js WebSocket Server
            |
      +-----+-----+
      |           |
      v           v
Patient Apps   Web Dashboard
      |           |
      +-----+-----+
            |
            v
       Updated Queue
```

This ensures that PostgreSQL remains the source of truth while WebSocket communication provides low-latency synchronization.

---

# **8. Functional Requirements**

## **8.1 Patient Application**

| **ID** | **Requirement** |
|---|---|
| **FR-P-01** | Patient shall register and log in using Supabase Auth. |
| **FR-P-02** | Patient shall be able to verify their account where verification is enabled. |
| **FR-P-03** | Application shall display registered clinics with search and filtering. |
| **FR-P-04** | Application shall display doctor profiles with specialisation, fee, duration, biography and rating. |
| **FR-P-05** | Patient shall be able to book an available appointment/token. |
| **FR-P-06** | Backend shall validate appointment availability and prevent conflicting bookings. |
| **FR-P-07** | Backend shall assign valid sequential token numbers for active queues. |
| **FR-P-08** | Application shall display token number and ETA after successful booking. |
| **FR-P-09** | Application shall maintain a WebSocket connection for real-time queue synchronization. |
| **FR-P-10** | Application shall update queue information when WebSocket queue events are received. |
| **FR-P-11** | Patient shall be able to cancel eligible tokens. |
| **FR-P-12** | Application shall display appointment history. |
| **FR-P-13** | Patient shall be able to submit a 1–5 star rating after completion. |
| **FR-P-14** | Patient shall be able to submit an optional written review. |
| **FR-P-15** | Patient shall be able to manage supported profile information. |

---

# **8.2 Receptionist Dashboard**

| **ID** | **Requirement** |
|---|---|
| **FR-R-01** | Receptionist shall authenticate using Supabase Auth. |
| **FR-R-02** | Backend shall enforce receptionist authorization on protected operations. |
| **FR-R-03** | Dashboard shall support clinic profile creation and updates. |
| **FR-R-04** | Dashboard shall support doctor CRUD operations. |
| **FR-R-05** | Dashboard shall support doctor schedule and token-cap configuration. |
| **FR-R-06** | Dashboard shall display real-time queue state using WebSocket communication. |
| **FR-R-07** | Receptionist shall start, pause, resume and advance queues. |
| **FR-R-08** | Receptionist shall skip tokens. |
| **FR-R-09** | Receptionist shall temporarily mark doctors unavailable. |
| **FR-R-10** | Receptionist shall issue walk-in tokens. |
| **FR-R-11** | Walk-in token creation shall not require a patient application account. |
| **FR-R-12** | Backend shall enforce clinic ownership/authorization rules. |
| **FR-R-13** | Dashboard shall display daily and monthly statistics. |
| **FR-R-14** | Queue changes shall be broadcast to relevant connected clients in real time. |

---

# **9. Non-Functional Requirements**

| **Category** | **Requirement** |
|---|---|
| **Performance** | API read operations should normally respond within 500 ms under expected project load. |
| **Database Reliability** | PostgreSQL shall maintain consistent relational data and support transactional operations where required. |
| **Security** | Protected API operations shall require valid Supabase authentication. |
| **Authorization** | Backend shall verify user role and clinic ownership before protected operations. |
| **Real-Time Latency** | Connected queue clients should receive queue updates with minimal delay through WebSocket communication. |
| **Scalability** | Next.js API and WebSocket components should be designed so they can be scaled independently when required. |
| **Availability** | Supabase provides managed database, authentication and storage infrastructure. |
| **Usability** | Patient application should require minimal training. Receptionist dashboard should be usable after a brief onboarding session. |
| **Data Privacy** | Patient information shall not be exposed to unauthorized users or other clinics. |
| **Reliability** | Failed token or queue operations shall return meaningful errors and shall not leave the system in an inconsistent state. |
| **Maintainability** | Backend, WebSocket and client responsibilities should remain separated to simplify maintenance and testing. |

---

# **10. Use Cases**

## **UC-01 — Receptionist Manages Live Queue**

| **Field** | **Description** |
|---|---|
| **Actor** | Receptionist |
| **Precondition** | Receptionist is authenticated and the selected doctor's queue is active. |
| **Main Flow** | 1. Receptionist opens queue dashboard. 2. Dashboard displays current queue state. 3. Receptionist selects "Next Token". 4. Request is sent to Next.js backend. 5. Backend validates authorization and updates PostgreSQL. 6. New queue state is generated. 7. WebSocket event is emitted. 8. Connected patient applications and dashboard receive the update. |
| **Alternate Flow** | Receptionist may skip a token, pause the queue or mark the doctor unavailable. |
| **Postcondition** | Queue state is updated and connected clients receive the latest state. |

---

## **UC-02 — Patient Books an Appointment**

| **Field** | **Description** |
|---|---|
| **Actor** | Patient |
| **Precondition** | Patient is authenticated and target clinic/doctor is active. |
| **Main Flow** | 1. Patient searches for clinic. 2. Patient selects doctor. 3. Patient selects available appointment. 4. Application sends booking request to Next.js backend. 5. Backend validates appointment availability. 6. PostgreSQL creates the appointment/token. 7. Token number and ETA are returned. 8. Patient sees confirmation. |
| **Alternate Flow** | If manual approval is enabled, appointment enters Pending state until receptionist approval. |
| **Postcondition** | Appointment/token is created and associated with the authenticated patient. |

---

## **UC-03 — Walk-In Token Creation**

| **Field** | **Description** |
|---|---|
| **Actor** | Receptionist |
| **Precondition** | Receptionist is authenticated and the selected doctor's queue is active. |
| **Main Flow** | 1. Receptionist selects doctor. 2. Selects "Issue Walk-In Token". 3. Request is sent to Next.js backend. 4. Backend validates queue state. 5. PostgreSQL creates the next valid token. 6. Queue state is updated. 7. WebSocket event is broadcast. 8. Dashboard displays the new token. |
| **Postcondition** | Walk-in token is added to the queue. |

---

## **UC-04 — Patient Tracks Queue Position**

| **Field** | **Description** |
|---|---|
| **Actor** | Patient |
| **Precondition** | Patient has an active token. |
| **Main Flow** | 1. Patient opens active token screen. 2. Application establishes WebSocket connection. 3. Current token, patient token, patients ahead and ETA are displayed. 4. Queue changes are received through WebSocket events. 5. Application updates the queue state immediately. |
| **Postcondition** | Patient has current information about their queue position. |

---

## **UC-05 — Clinic Onboarding**

| **Field** | **Description** |
|---|---|
| **Actor** | Receptionist |
| **Precondition** | Receptionist has a valid account. |
| **Main Flow** | 1. Receptionist registers through the application. 2. Supabase Auth creates the account. 3. Email verification is completed where enabled. 4. Receptionist creates clinic profile. 5. Clinic logo can be uploaded to Supabase Storage. 6. Receptionist adds doctors. 7. Clinic becomes available according to its configured status. |
| **Postcondition** | Clinic profile and initial configuration are created. |

---

# **11. Technology Stack**

| **Layer** | **Technology** |
|---|---|
| **Mobile Application** | Flutter + Dart |
| **Web Dashboard** | React.js |
| **Backend / API** | Next.js |
| **Authentication** | Supabase Auth |
| **Database** | Supabase PostgreSQL |
| **File Storage** | Supabase Storage |
| **Real-Time Communication** | Node.js + Express.js + WebSocket |
| **Push Notifications** | Firebase Cloud Messaging |
| **Database Hosting** | Supabase |
| **API Communication** | HTTPS / REST |
| **Real-Time Communication** | WebSocket |

---

# **12. Constraints & Assumptions**

## **12.1 Constraints**

- All core business logic resides in the Next.js backend.
- Clients do not directly modify database records.
- Supabase Auth is the sole authentication mechanism.
- Clerk is not used.
- MongoDB and Mongoose are not used.
- PostgreSQL is the primary persistent database.
- Supabase Storage is used for application file storage.
- Real-time queue synchronization is implemented through a custom Node.js + Express WebSocket server.
- WebSocket communication is responsible for real-time delivery but does not replace the authoritative database.
- Next.js remains responsible for validating and executing business operations.
- Walk-in token issuance does not require a patient application account.
- FCM may be used for background push notifications.
- The system targets Android devices supported by the selected Flutter version.
- HTTPS is required for production API communication.
- Secure WebSocket communication (WSS) is required in production.

---

## **12.2 Assumptions**

- Each receptionist is associated with an appropriate clinic through the application's authorization model.
- Patients have internet-connected mobile devices.
- Patients can authenticate through Supabase Auth.
- Doctor schedules are configured by the receptionist.
- Deactivating a doctor hides the doctor from new patient bookings while preserving historical records.
- Clinics operate within a single time zone unless multi-time-zone support is added later.
- PostgreSQL remains the authoritative source of appointment and queue data.
- WebSocket clients may disconnect and reconnect without permanently losing queue state because the latest authoritative state can be retrieved from the backend.
- Supabase services remain available during normal clinic operating hours.

---

# **13. Updated Architecture Summary**

The final ClinicQ architecture can be summarized as follows:

```text
                         CLINICQ
                            |
          +-----------------+-----------------+
          |                                   |
          v                                   v
   Flutter Mobile App                  React Web Dashboard
          |                                   |
          | HTTPS                             | HTTPS
          |                                   |
          +----------------+------------------+
                           |
                           v
                  +----------------+
                  |    Next.js     |
                  | Backend / API  |
                  +----------------+
                     |          |
                     |          |
                     v          v
              Supabase      Supabase
                Auth        Storage
                     |
                     v
              PostgreSQL DB
                     ^
                     |
              Authoritative State
                     |
                     |
          +----------+----------+
          |                     |
          v                     v
   Next.js Queue Logic    Node.js + Express
                               |
                         WebSocket Server
                               |
                    +----------+----------+
                    |                     |
                    v                     v
             Flutter Patients      React Dashboard
                    |
                    v
                   FCM
             Background Alerts
```

### **Core Architectural Principle**

**Supabase PostgreSQL is the source of truth.**

**Next.js is the primary backend and business-logic layer.**

**Node.js + Express + WebSocket provides real-time communication.**

**Supabase Auth handles the complete authentication lifecycle.**

**Supabase Storage handles application file storage.**

**Flutter provides the patient mobile interface.**

**React.js provides the receptionist dashboard.**

**FCM provides background push notifications where required.**

---

*— End of Document —*