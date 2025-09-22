import express from 'express';
import session from 'express-session';
import bodyParser from 'body-parser';
import { Sequelize, DataTypes } from 'sequelize';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const sequelize = new Sequelize('pr-role', 'postgres', '12344321', {
    host: 'localhost',
    dialect: 'postgres'
});

const Role = sequelize.define('Role', {
    id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
    },
    name: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true,
    }
});

const User = sequelize.define('User', {
    id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
    },
    login: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true,
    },
    password: {
        type: DataTypes.STRING,
        allowNull: false,
    },
    roleId: {
        type: DataTypes.INTEGER,
        references: {
            model: Role,
            key: 'id',
        },
        allowNull: false,
    },
});

Role.hasMany(User, { foreignKey: 'roleId'});
User.belongsTo(Role, { foreignKey: 'roleId'});

const app = express();
app.use(bodyParser.urlencoded({ extended: true }));
app.use(
    session({
        secret: 'secret-key',
        resave: false,
        saveUninitialized: false,
        cookie: { secure: false, maxAge: 24 * 60 * 60 * 1000 }
    })
);

app.use(express.static(path.join(__dirname, 'public')));

// Создание стандартных ролей
async function createDefaultRoles() {
    try {
        await Role.findOrCreate({ where: { name: 'Админ' } });
        await Role.findOrCreate({ where: { name: 'Пользователь' } });
        await Role.findOrCreate({ where: { name: 'Модератор' } });
        console.log('Стандартные роли созданы');
    } catch (error) {
        console.log('Ошибка создания ролей:', error);
    }
}

//проверка авторизации
function isAuthenticated(req, res, next) {
    if (req.session.user) {
        next();
    } else {
        res.redirect('/login');
    }
}

//проверка роли юзера
function hasRole(roleName) {
    return async (req, res, next) => {
        if (req.session.user) {
            try {
                const user = await User.findByPk(req.session.user.id, {include: Role});
                if (user && user.Role.name === roleName) {
                    next();
                } else {
                    res.status(403).send('Доступ запрещен');
                }
            } catch (error) {
                res.status(500).send('Ошибка сервера');
            }
        } else {
            res.redirect('/login');
        }
    }
}

app.get('/', (req, res) => {
    if (req.session.user) {
        res.redirect('/profile');
    } else {
        res.redirect('/login');
    }
});

app.get('/register', async(req, res) => {
    try {
        const roles = await Role.findAll();
        res.send(`
            <!DOCTYPE html>
            <html>
            <head>
                <title>Регистрация</title>
            </head>
            <body>
                <h1>Регистрация</h1>
                <form method="POST" action="/register">
                    <div>
                        <label>Логин:</label>
                        <input type="text" name="login" required>
                    </div>
                    <div>
                        <label>Пароль:</label>
                        <input type="password" name="password" required>
                    </div>
                    <div>
                        <label>Роль:</label>
                        <select name="roleId" required>
                            ${roles.map(role => `<option value="${role.id}">${role.name}</option>`).join('')}
                        </select>
                    </div>
                    <button type="submit">Зарегистрироваться</button>
                </form>
                <p>Уже есть аккаунт? <a href="/login">Войти</a></p>
            </body>
            </html>
        `);
    } catch (error) {
        res.status(500).send('Ошибка загрузки формы регистрации');
    }
});

app.post('/register', async (req, res) => {
    const { login, password, roleId } = req.body;
    try {
        const role = await Role.findByPk(roleId);
        if (!role) {
            return res.status(400).send('Роль не найдена');
        }
        
        const existingUser = await User.findOne({ where: { login } });
        if (existingUser) {
            return res.status(400).send('Пользователь с таким логином уже существует');
        }
        
        const user = await User.create({ 
            login, 
            password,
            roleId 
        });
        
        res.redirect('/login');
    } catch (error) {
        res.status(400).send('Ошибка регистрации: ' + error.message);
    }
});

app.get('/login', (req, res) => {
    res.send(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Вход</title>
        </head>
        <body>
            <h1>Вход</h1>
            <form method="POST" action="/login">
                <div>
                    <label>Логин:</label>
                    <input type="text" name="login" required>
                </div>
                <div>
                    <label>Пароль:</label>
                    <input type="password" name="password" required>
                </div>
                <button type="submit">Войти</button>
            </form>
            <p>Нет аккаунта? <a href="/register">Зарегистрироваться</a></p>
        </body>
        </html>
    `);
});

app.post('/login', async (req, res) => {
    const { login, password } = req.body;
    try {
        const user = await User.findOne({ 
            where: { login, password }, 
            include: Role 
        });
        
        if (user) {
            req.session.user = { 
                id: user.id, 
                login: user.login, 
                role: user.Role.name 
            };
            res.redirect('/profile');
        } else {
            res.status(401).send('Неверный логин или пароль');
        }
    } catch (error) {
        res.status(500).send('Ошибка сервера: ' + error.message);
    }
});

app.get('/profile', isAuthenticated, (req, res) => {
    res.send(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Профиль</title>
        </head>
        <body>
            <h1>Добро пожаловать, ${req.session.user.login}!</h1>
            <p>Ваша роль: ${req.session.user.role}</p>
            <a href="/logout">Выйти</a>
            ${req.session.user.role === 'Админ' ? '<br><a href="/admin">Админ панель</a>' : ''}
        </body>
        </html>
    `);
});

app.get('/admin', isAuthenticated, hasRole('Админ'), (req, res) => {
    res.send(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Админ панель</title>
        </head>
        <body>
            <h1>Добро пожаловать в админ панель!</h1>
            <p>Только для администраторов</p>
            <a href="/profile">Назад в профиль</a>
            <br>
            <a href="/logout">Выйти</a>
        </body>
        </html>
    `);
});

app.get('/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            return res.status(500).send('Ошибка выхода');
        }
        res.redirect('/login');
    });
});

// Запуск сервера
async function startServer() {
    try {
        await sequelize.sync({ force: false });
        await createDefaultRoles();
        const PORT = 3000;
        app.listen(PORT, () => {
            console.log(`Server running on port ${PORT}`);
        });
    } catch (error) {
        console.log('Ошибка запуска:', error);
    }
}

startServer();