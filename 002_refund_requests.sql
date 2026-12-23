-- Refund requests filed by students/alumni and confirmed by an administrator.
-- Run once in DBeaver against the Railway database.
CREATE TABLE IF NOT EXISTS RefundRequest (
  RefundID INT AUTO_INCREMENT PRIMARY KEY,
  RequestID INT NOT NULL,
  RequesterID INT NOT NULL,
  Reason VARCHAR(255) NOT NULL,
  RefundContact VARCHAR(50) NULL,
  Amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  Status VARCHAR(20) NOT NULL DEFAULT 'Pending',
  AdminNote VARCHAR(255) NULL,
  ReviewedBy INT NULL,
  CreatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ReviewedAt TIMESTAMP NULL,
  INDEX idx_refund_request (RequestID),
  INDEX idx_refund_status (Status)
);
