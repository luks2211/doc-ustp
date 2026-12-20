-- REFUND PROCESS. Run ONCE in the `railway` database (DBeaver: Alt+X).
-- A requester asks for a refund of ONE cancelled, paid request item.
-- Only an Admin can approve or reject it.

CREATE TABLE IF NOT EXISTS Refund (
  RefundID      INT           NOT NULL AUTO_INCREMENT,
  RequestItemID INT           NOT NULL,
  RequesterID   INT           NOT NULL,
  Amount        DECIMAL(10,2) NOT NULL,            -- copies x processing fee
  Reason        VARCHAR(255)  NOT NULL,            -- why the requester wants it
  Status        VARCHAR(10)   NOT NULL DEFAULT 'Pending',
  RequestedAt   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  AdminID       INT           NULL,                -- empty until reviewed
  ReviewedAt    DATETIME      NULL,                -- empty until reviewed
  AdminNote     VARCHAR(255)  NULL,
  RefundRef     VARCHAR(60)   NULL,                -- GCash refund no. / 'Cash refund at registrar'
  PRIMARY KEY (RefundID),
  CONSTRAINT chk_refund_amount CHECK (Amount > 0),
  CONSTRAINT chk_refund_reason CHECK (CHAR_LENGTH(TRIM(Reason)) > 0),
  CONSTRAINT chk_refund_status CHECK (Status IN ('Pending','Approved','Rejected')),
  CONSTRAINT chk_refund_review CHECK (
       (Status = 'Pending' AND AdminID IS NULL AND ReviewedAt IS NULL)
    OR (Status <> 'Pending' AND AdminID IS NOT NULL AND ReviewedAt IS NOT NULL)),
  CONSTRAINT chk_refund_ref CHECK (Status <> 'Approved' OR RefundRef IS NOT NULL),
  CONSTRAINT fk_refund_item      FOREIGN KEY (RequestItemID) REFERENCES RequestItem (RequestItemID),
  CONSTRAINT fk_refund_requester FOREIGN KEY (RequesterID)   REFERENCES Users (UserID),
  CONSTRAINT fk_refund_admin     FOREIGN KEY (AdminID)       REFERENCES Users (UserID),
  INDEX idx_refund_item   (RequestItemID, Status),
  INDEX idx_refund_status (Status, RequestedAt)
) ENGINE = InnoDB;

DROP TRIGGER IF EXISTS trg_refund_bi;
DROP TRIGGER IF EXISTS trg_refund_bu;

DELIMITER $$

CREATE TRIGGER trg_refund_bi BEFORE INSERT ON Refund
FOR EACH ROW
BEGIN
  DECLARE v_copies INT;
  DECLARE v_fee DECIMAL(10,2);
  DECLARE v_item_status VARCHAR(20);
  DECLARE v_payment VARCHAR(10);
  DECLARE v_owner INT;

  IF NEW.Status <> 'Pending' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A new refund must start as Pending';
  END IF;

  SELECT ri.Copies, dt.ProcessingFee, ri.ItemStatus, rq.PaymentStatus, rq.RequesterID
    INTO v_copies, v_fee, v_item_status, v_payment, v_owner
    FROM RequestItem ri
    JOIN Request rq      ON rq.RequestID = ri.RequestID
    JOIN DocumentType dt ON dt.DocTypeID = ri.DocTypeID
   WHERE ri.RequestItemID = NEW.RequestItemID;

  IF v_owner IS NULL OR v_owner <> NEW.RequesterID THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only the owner of the request can ask for a refund';
  END IF;
  IF v_item_status <> 'Cancelled' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only a Cancelled item can be refunded';
  END IF;
  IF v_payment <> 'Paid' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only a Paid request can be refunded';
  END IF;
  IF NEW.Amount <> v_copies * v_fee THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Refund amount must equal copies x processing fee';
  END IF;
  IF (SELECT COUNT(*) FROM Refund
       WHERE RequestItemID = NEW.RequestItemID
         AND Status IN ('Pending','Approved')) > 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This item already has a pending or approved refund';
  END IF;
END$$

CREATE TRIGGER trg_refund_bu BEFORE UPDATE ON Refund
FOR EACH ROW
BEGIN
  IF OLD.Status <> 'Pending' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A decided refund cannot be changed';
  END IF;
  IF NEW.RequestItemID <> OLD.RequestItemID OR NEW.RequesterID <> OLD.RequesterID
     OR NEW.Amount <> OLD.Amount THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Refund item, requester and amount cannot be changed';
  END IF;
  IF NEW.AdminID IS NOT NULL
     AND (SELECT COUNT(*) FROM Users WHERE UserID = NEW.AdminID AND Role = 'Admin') = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only an Admin can decide a refund';
  END IF;
END$$

DELIMITER ;
