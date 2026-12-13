import os
from getpass import getpass

import psycopg
from pwdlib import PasswordHash

password_hasher = PasswordHash.recommended()


def create_admin(email: str, password: str):
    email = email.strip().lower()

    if not email or not password.strip():
        raise ValueError("Email and password are required.")

    password_hash = password_hasher.hash(password)

    with psycopg.connect(os.environ["DATABASE_URL"]) as connection:
        admin = connection.execute(
            """
            INSERT INTO users (email, password_hash, role)
            VALUES (%s, %s, 'admin')
            ON CONFLICT (email) DO NOTHING
            RETURNING id
            """,
            (email, password_hash),
        ).fetchone()

    if admin is None:
        raise ValueError("Email already registered.")

    return admin[0]


if __name__ == "__main__":
    email = input("Enter admin email: ")
    password = getpass("Enter admin password: ")
    confirm_password = getpass("Confirm password: ")

    if password != confirm_password:
        print("Passwords do not match.")
    else:
        try:
            create_admin(email, password)
            print("Admin account created successfully.")
        except ValueError as error:
            print(error)