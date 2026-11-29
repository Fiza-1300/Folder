# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Babel](https://babeljs.io/) for Fast Refresh
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/) for Fast Refresh

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.


we have 3 major folders
frontend:
->navigate to frontend folder
->npm install
->npm run dev
->and it start running on http://localhost:5173/

backend
->SQLite db use kiya hai
->navigate to backend folder
->python -m venv venv
->.\venv\Scripts\python.exe -m pip install -r requirements.txt
->.\venv\Scripts\python.exe -m uvicorn main:app --reload --port 5000

ai-service
->navigate to ai-service folder
->.\venv\Scripts\Activate.ps1 // leave it when not needed
->python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000