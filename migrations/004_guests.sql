CREATE TABLE guests (
 owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 expires INTEGER NOT NULL
);
CREATE INDEX guest_expiry ON guests(expires);
CREATE TRIGGER library_transfer AFTER UPDATE OF owner ON documents BEGIN
 UPDATE users SET revision=revision+1 WHERE id IN (old.owner,new.owner);
END;
