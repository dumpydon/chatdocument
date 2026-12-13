CREATE TRIGGER replace_version BEFORE UPDATE OF id ON documents BEGIN
 DELETE FROM chunks WHERE doc=old.id;
 UPDATE users SET revision=revision+1 WHERE id=old.owner;
END;
