-- Apply once to the Railway MySQL database before deploying the integrated app.
-- All added fields are nullable or have defaults; existing rows are preserved.

ALTER TABLE Users
  ADD COLUMN StudentID VARCHAR(30) NULL AFTER UserID,
  ADD UNIQUE KEY uq_users_student_id (StudentID),
  ADD COLUMN FirstName VARCHAR(50) NULL,
  ADD COLUMN MiddleName VARCHAR(50) NULL,
  ADD COLUMN LastName VARCHAR(50) NULL,
  ADD COLUMN Suffix VARCHAR(15) NULL,
  ADD COLUMN Affiliation VARCHAR(10) NULL,
  ADD COLUMN YearGraduated SMALLINT UNSIGNED NULL,
  ADD COLUMN College VARCHAR(150) NULL,
  ADD COLUMN Degree VARCHAR(150) NULL,
  ADD COLUMN Course VARCHAR(100) NULL,
  ADD COLUMN YearLevel VARCHAR(20) NULL,
  ADD COLUMN RecordName VARCHAR(100) NULL,
  ADD COLUMN ContactNumber VARCHAR(30) NULL,
  ADD COLUMN Address VARCHAR(255) NULL;

ALTER TABLE Request
  ADD COLUMN PaymentMethod VARCHAR(15) NULL;

ALTER TABLE RequestItem
  ADD COLUMN RequestedScheduleID INT NULL,
  ADD KEY idx_requestitem_requested_schedule (RequestedScheduleID),
  ADD CONSTRAINT fk_requestitem_requested_schedule
    FOREIGN KEY (RequestedScheduleID) REFERENCES Schedule (ScheduleID)
    ON UPDATE CASCADE ON DELETE SET NULL;

ALTER TABLE Schedule
  ADD COLUMN IsClosed TINYINT(1) NOT NULL DEFAULT 0;

ALTER TABLE ActionLog
  ADD COLUMN ActionData JSON NULL;
