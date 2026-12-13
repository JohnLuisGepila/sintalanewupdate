# SINTALA backend

The PHP backend of SINTALA. It runs on Apache with PHP (for example, XAMPP) and stores its data in Supabase.

## What is here

- `config/supabase.example.php` – template for the connection settings
- `config/supabase.php` – the real settings with the secret key (**not in GitHub**; you make it from the template)
- `helpers/supabase_request.php` – sends requests to Supabase (one connection is reused within each request)
- `middleware/auth_middleware.php` – sessions, sign-in checks and role checks
- `public/auth.php` – sign-in, sign-out, accounts, students, profiles and passwords
- `public/curriculum.php` – subjects and program curricula, classes, grades, advising, appointments, notifications, and the Admin's view-only system-wide grades and appointments

## Setting up on a new computer

1. In `config`, copy `supabase.example.php` and name the copy `supabase.php`.
2. Put the real Supabase secret key in `supabase.php`. Ask the project lead for it.
   **Never upload `supabase.php` to GitHub.**
3. Start Apache in XAMPP and open `sintala-main/login.html`.

## Accounts and roles

- There is one Super Admin, and it already exists in the database.
- The Super Admin creates Faculty and Admin accounts, approves new Admin accounts, promotes Faculty to Admin, demotes Admins, and edits student details.
- Admins and the Super Admin create student accounts. Student Numbers are generated automatically: `YEAR-NNNNN-MN-0` (Main campus only for now).
- Only PUP emails are accepted: `@pup.edu.ph` for Faculty and Admins, `@iskolarngbayan.pup.edu.ph` for students.
- An Admin promoted from Faculty keeps Faculty access (`users.is_faculty = true`) and chooses the Admin or Faculty workspace after signing in. An Admin created directly has the Admin dashboard only.

## Things to update by hand

- **Current term:** the code treats `2026-2027 · 1st Semester` as the current term. Each new semester, search `public/curriculum.php` for `2026-2027` and `1st Semester` and update them.
