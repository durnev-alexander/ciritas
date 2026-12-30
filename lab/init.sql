USE ciritas_lab;
SET NAMES utf8mb4;
CREATE TABLE csSoftGroups (ID INT PRIMARY KEY AUTO_INCREMENT, Name VARCHAR(150), OrderIndex INT DEFAULT 10, IsActive INT DEFAULT 1, Description TEXT);
CREATE TABLE csSoftProducts (
 ID INT PRIMARY KEY AUTO_INCREMENT, SoftGroupID INT, Name VARCHAR(200),
 IsActive INT DEFAULT 1, OrderAllow INT DEFAULT 0, OrderIndex INT DEFAULT 10,
 ShortDescr MEDIUMTEXT, Features MEDIUMTEXT, About MEDIUMTEXT, PriceDescr TEXT
);
CREATE TABLE csSoftPrices (ID INT PRIMARY KEY AUTO_INCREMENT, SoftProductID INT, Title VARCHAR(150), Price DECIMAL(12,2), IsActive INT DEFAULT 1, OrderIndex INT DEFAULT 10);
CREATE TABLE csSoftShots (ID INT PRIMARY KEY AUTO_INCREMENT, SoftProductID INT, FileFull VARCHAR(255), FileThumb VARCHAR(255), Description TEXT, IsActive INT DEFAULT 1, OrderIndex INT DEFAULT 10);
CREATE TABLE csSoftDownloads (ID INT PRIMARY KEY AUTO_INCREMENT, SoftProductID INT, FileName VARCHAR(255), Description TEXT, IsActive INT DEFAULT 1, OrderIndex INT DEFAULT 10);
CREATE TABLE prod_descr (ID INT PRIMARY KEY AUTO_INCREMENT, ProductID INT, Title VARCHAR(255), Content MEDIUMTEXT, IsActive INT DEFAULT 1, OrderIndex INT DEFAULT 10);
CREATE TABLE csSettings (ID INT PRIMARY KEY AUTO_INCREMENT, Name VARCHAR(120), Value TEXT);
CREATE TABLE csPages (ID INT PRIMARY KEY AUTO_INCREMENT, PageName VARCHAR(120), Content MEDIUMTEXT);
CREATE TABLE csNews (ID INT PRIMARY KEY AUTO_INCREMENT, Title VARCHAR(200), IsPublish INT DEFAULT 0, NewsDate VARCHAR(40), FullDescr TEXT, ShortDescr TEXT);
CREATE TABLE faq_category (ID INT PRIMARY KEY AUTO_INCREMENT, Title VARCHAR(150), IsActive INT, OrderIndex INT);
CREATE TABLE faq (ID INT PRIMARY KEY AUTO_INCREMENT, CategoryID INT, Question TEXT, Answer TEXT, IsActive INT, OrderIndex INT);
CREATE TABLE csProductSeo (ProductID INT PRIMARY KEY, SeoTitle VARCHAR(255), SeoDescription VARCHAR(500), SeoKeywords TEXT, IsIndexable INT DEFAULT 1);
INSERT INTO csSoftGroups (ID,Name) VALUES (1,'Учебная группа');
INSERT INTO csSoftProducts (ID,SoftGroupID,Name,ShortDescr,Features,About) VALUES
 (1,1,'CIRITAS-LAB','<p>Локальный стенд 1.5</p>','<p>Проверка каталога</p>','<h2>О программе</h2><p>Тестовые данные</p>');
INSERT INTO csProductSeo VALUES(1,'CIRITAS-LAB','Локальный стенд 1.5','',1);
INSERT INTO csSettings (Name,Value) VALUES ('FooterCopyright','CIRITAS-LAB');
