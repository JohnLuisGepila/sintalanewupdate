# SINTALA

An integrated academic monitoring and advising system for the Polytechnic University of the Philippines (Main campus).

## Folders

- `sintala-main/` – the website (HTML, CSS and JavaScript)
- `backend/` – the PHP backend that talks to the Supabase database. See `backend/README.md`.

## Running it on your computer

1. Install XAMPP and put this folder in `C:\xampp\htdocs\`.
2. Set up `backend/config/supabase.php` as described in `backend/README.md`.
3. Start Apache in XAMPP and open
   `http://localhost/SINTALA-updated-main/sintala-main/login.html`

## Who signs in where

| Account | Signs in with | Opens |
|---|---|---|
| Student | Student Number, birthday and password | Student dashboard |
| Faculty | PUP Webmail (@pup.edu.ph) and password | Faculty dashboard |
| Admin | PUP Webmail and password | Admin dashboard. An Admin promoted from Faculty first chooses the Admin or Faculty workspace. |
| Super Admin | PUP Webmail and password | Super Admin dashboard |

## Never upload

`backend/config/supabase.php` holds the Supabase secret key. It is listed in `.gitignore`.
If it is ever uploaded by mistake, create a new secret key in Supabase right away; deleting the file from GitHub is not enough, because its history keeps it.
