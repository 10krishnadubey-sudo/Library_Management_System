-- ========================================================================
-- Library Management System with Fines and Holds
-- Complete MySQL 8.0 Database Schema
-- Database: library_management
-- ========================================================================

CREATE DATABASE IF NOT EXISTS `library_management`
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE `library_management`;

-- 1. Library Table
CREATE TABLE IF NOT EXISTS `Library` (
    `Library_ID` INT AUTO_INCREMENT PRIMARY KEY,
    `Library_Name` VARCHAR(255) NOT NULL,
    `Address` VARCHAR(255) DEFAULT NULL,
    `Phone` VARCHAR(20) DEFAULT NULL,
    `Email` VARCHAR(100) DEFAULT NULL,
    `Created_At` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Librarian Table
CREATE TABLE IF NOT EXISTS `Librarian` (
    `Librarian_ID` INT AUTO_INCREMENT PRIMARY KEY,
    `Library_ID` INT NOT NULL DEFAULT 1,
    `Librarian_Name` VARCHAR(100) NOT NULL,
    `Email` VARCHAR(100) NOT NULL UNIQUE,
    `Password_Hash` VARCHAR(255) NOT NULL,
    `Account_Status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `Created_At` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT `fk_librarian_library`
        FOREIGN KEY (`Library_ID`) REFERENCES `Library` (`Library_ID`)
        ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Category Table
CREATE TABLE IF NOT EXISTS `Category` (
    `Category_ID` INT AUTO_INCREMENT PRIMARY KEY,
    `Category_Name` VARCHAR(100) NOT NULL UNIQUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Book Table
CREATE TABLE IF NOT EXISTS `Book` (
    `Book_ID` INT AUTO_INCREMENT PRIMARY KEY,
    `Library_ID` INT NOT NULL DEFAULT 1,
    `Category_ID` INT NOT NULL,
    `Title` VARCHAR(255) NOT NULL,
    `Author` VARCHAR(255) NOT NULL,
    `Publisher` VARCHAR(255) NOT NULL,
    `Publication_Year` INT NOT NULL,
    `Created_At` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT `fk_book_library`
        FOREIGN KEY (`Library_ID`) REFERENCES `Library` (`Library_ID`)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `fk_book_category`
        FOREIGN KEY (`Category_ID`) REFERENCES `Category` (`Category_ID`)
        ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Copy Table
CREATE TABLE IF NOT EXISTS `Copy` (
    `Copy_ID` INT AUTO_INCREMENT PRIMARY KEY,
    `Book_ID` INT NOT NULL,
    `Accession_Number` VARCHAR(50) NOT NULL UNIQUE,
    `Copy_Status` ENUM('AVAILABLE', 'ISSUED', 'DAMAGED', 'LOST') NOT NULL DEFAULT 'AVAILABLE',
    `Acquisition_Date` DATE NOT NULL,
    `Replacement_Cost` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    CONSTRAINT `fk_copy_book`
        FOREIGN KEY (`Book_ID`) REFERENCES `Book` (`Book_ID`)
        ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Member Table
CREATE TABLE IF NOT EXISTS `Member` (
    `Member_ID` INT AUTO_INCREMENT PRIMARY KEY,
    `Member_Name` VARCHAR(100) NOT NULL,
    `Email` VARCHAR(100) NOT NULL UNIQUE,
    `Phone` VARCHAR(20) DEFAULT NULL,
    `Password_Hash` VARCHAR(255) NOT NULL,
    `Account_Status` ENUM('PENDING', 'ACTIVE', 'SUSPENDED') NOT NULL DEFAULT 'PENDING',
    `Registration_Date` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Loan Table
CREATE TABLE IF NOT EXISTS `Loan` (
    `Loan_ID` INT AUTO_INCREMENT PRIMARY KEY,
    `Member_ID` INT NOT NULL,
    `Copy_ID` INT NOT NULL,
    `Librarian_ID` INT NOT NULL,
    `Issue_Date` DATE NOT NULL,
    `Due_Date` DATE NOT NULL,
    `Return_Date` DATE DEFAULT NULL,
    `Loan_Status` ENUM('ACTIVE', 'RETURNED', 'LOST') NOT NULL DEFAULT 'ACTIVE',
    CONSTRAINT `fk_loan_member`
        FOREIGN KEY (`Member_ID`) REFERENCES `Member` (`Member_ID`)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `fk_loan_copy`
        FOREIGN KEY (`Copy_ID`) REFERENCES `Copy` (`Copy_ID`)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `fk_loan_librarian`
        FOREIGN KEY (`Librarian_ID`) REFERENCES `Librarian` (`Librarian_ID`)
        ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Hold Table
CREATE TABLE IF NOT EXISTS `Hold` (
    `Hold_ID` INT AUTO_INCREMENT PRIMARY KEY,
    `Member_ID` INT NOT NULL,
    `Book_ID` INT NOT NULL,
    `Copy_ID` INT DEFAULT NULL,
    `Request_Date` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `Hold_Status` ENUM('WAITING', 'READY', 'FULFILLED', 'EXPIRED', 'CANCELLED') NOT NULL DEFAULT 'WAITING',
    `Allocation_Date` TIMESTAMP NULL DEFAULT NULL,
    `Expiry_Date` TIMESTAMP NULL DEFAULT NULL,
    CONSTRAINT `fk_hold_member`
        FOREIGN KEY (`Member_ID`) REFERENCES `Member` (`Member_ID`)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `fk_hold_book`
        FOREIGN KEY (`Book_ID`) REFERENCES `Book` (`Book_ID`)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `fk_hold_copy`
        FOREIGN KEY (`Copy_ID`) REFERENCES `Copy` (`Copy_ID`)
        ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Fine Table
CREATE TABLE IF NOT EXISTS `Fine` (
    `Fine_ID` INT AUTO_INCREMENT PRIMARY KEY,
    `Loan_ID` INT NOT NULL,
    `Charge_Type` ENUM('OVERDUE', 'REPLACEMENT') NOT NULL,
    `Amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    `Charge_Date` DATE NOT NULL,
    `Fine_Status` ENUM('UNPAID', 'PAID') NOT NULL DEFAULT 'UNPAID',
    UNIQUE KEY `unique_loan_charge` (`Loan_ID`, `Charge_Type`),
    CONSTRAINT `fk_fine_loan`
        FOREIGN KEY (`Loan_ID`) REFERENCES `Loan` (`Loan_ID`)
        ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. Payment Table
CREATE TABLE IF NOT EXISTS `Payment` (
    `Payment_ID` INT AUTO_INCREMENT PRIMARY KEY,
    `Fine_ID` INT NOT NULL UNIQUE,
    `Payment_Date` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `Amount_Paid` DECIMAL(10,2) NOT NULL,
    `Payment_Method` ENUM('CASH', 'UPI') NOT NULL,
    `Payment_Status` ENUM('SUCCESSFUL', 'FAILED') NOT NULL DEFAULT 'SUCCESSFUL',
    CONSTRAINT `fk_payment_fine`
        FOREIGN KEY (`Fine_ID`) REFERENCES `Fine` (`Fine_ID`)
        ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ========================================================================
-- Initial Seeds
-- ========================================================================

-- Insert default Library record (Library_ID = 1)
INSERT INTO `Library` (`Library_ID`, `Library_Name`, `Address`, `Phone`, `Email`)
VALUES (1, 'ReadWell Central Library', '123 Knowledge Avenue, Central City', '+91 9876543210', 'library@readwell.org')
ON DUPLICATE KEY UPDATE `Library_Name` = VALUES(`Library_Name`);

-- Insert default Categories
INSERT INTO `Category` (`Category_Name`) VALUES
    ('Computer Science'),
    ('Fiction'),
    ('Non-Fiction'),
    ('Science & Technology'),
    ('Mathematics'),
    ('History'),
    ('Literature'),
    ('Biography')
ON DUPLICATE KEY UPDATE `Category_Name` = VALUES(`Category_Name`);
