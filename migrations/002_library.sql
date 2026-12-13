CREATE TABLE documents (
 id TEXT PRIMARY KEY,
 owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 name TEXT NOT NULL,
 key TEXT NOT NULL,
 version INTEGER NOT NULL,
 pages INTEGER NOT NULL,
 created INTEGER NOT NULL,
 UNIQUE(owner,key)
);
CREATE TABLE chunks(
 id INTEGER PRIMARY KEY,
 doc TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
 page INTEGER NOT NULL,
 body TEXT NOT NULL
);
CREATE INDEX by_document ON chunks(doc,page);
CREATE VIRTUAL TABLE search USING fts5(body, content='chunks', content_rowid='id', tokenize='porter unicode61');
CREATE TRIGGER index_chunk AFTER INSERT ON chunks BEGIN
 INSERT INTO search(rowid,body) VALUES(new.id,new.body);
END;
CREATE TRIGGER forget_chunk AFTER DELETE ON chunks BEGIN
 INSERT INTO search(search,rowid,body) VALUES('delete',old.id,old.body);
END;
CREATE TRIGGER library_insert AFTER INSERT ON documents BEGIN
 UPDATE users SET revision=revision+1 WHERE id=new.owner;
END;
CREATE TRIGGER library_delete AFTER DELETE ON documents BEGIN
 UPDATE users SET revision=revision+1 WHERE id=old.owner;
END;
