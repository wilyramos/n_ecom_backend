//File: backend/src/server.ts

import express from 'express'
import morgan from 'morgan'
import connectDB from './config/db'
import dotenv from 'dotenv'
import path from 'path'
import authRouter from './routes/authRouter'
import productRouter from './routes/productRouter'
import categoryRouter from './routes/categoryRouter'
import cartRouter from './routes/cartRouter'
import orderRouter from './routes/orderRouter'
import saleRouter from './routes/saleRouter'
import userRouter from './routes/userRouter'
import purchaseRouter from './routes/purchaseRouter'
import brandRouter from './routes/brandRouter'
import sectionRouter from './modules/section/section.router'
import advertisementRouter from './modules/advertisement/advertisement.routes'
import pageRouter from './modules/page/page.routes'


// Cors
import cors from 'cors'
import { globalErrorHandler } from './middleware/error.middleware'
import lineRouter from './routes/line.router'

// v2
import productRouterV2 from './modules/product/product.routes'
import saleRouterV2 from './modules/sale/sale.routes'
import cashRouter from './modules/cash/cash.routes'
import sliderBannerRouter from './modules/sliderbanner/sliderbanner.routes'
import claimRouter from './modules/claim/claim.router'
import userRouterV2 from './modules/users/users.router'
import attendanceRouter from './modules/attendance/attendance.routes'

// Módulos Renovados (v3 / Modular Pattern)
import pedidoRouter from './modules/pedidos/pedido.routes'
import webhookRouterV3 from './modules/webhooks/webhook.routes'
import ticketRouter from './modules/ticket/ticket.routes'
import inventoryRouter from './modules/inventory/inventory.routes'
import notificacionesRouter from './modules/notificaciones/notificaciones.routes'
import resenasRouter from './modules/resenas/resena.routes'
import correosRouter from './modules/correos/correo.routes'
import clientesRouter from './modules/clientes/clientes.routes'
import rolesRouter from './modules/roles/roles.routes'
import reportsRouterV3 from './modules/reports/reports.routes'
import seoRouter from './modules/seo/seo.routes'
import cuponRouter from './modules/cupon/cupon.routes'
import configuracionRouter from './modules/configuracion/configuracion.routes'

import setupSwagger from './config/swagger.config'
import collectionRouter from './modules/collection/collection.router'
import { mediaRouter } from './modules/media'

dotenv.config()

const app = express()

// Enable trust proxy to get the correct client IP address when behind a reverse proxy
app.set('trust proxy', true)

connectDB()

app.use(morgan('dev'))
// Las importaciones CSV usan su propio parser con límite de 2 MB (en su router); el resto, el límite por defecto
const RUTAS_IMPORTACION_CSV = ['/api/inventario/importar-conteo', '/api/products/v2/importar']
const jsonPorDefecto = express.json()
app.use((req, res, next) => (RUTAS_IMPORTACION_CSV.includes(req.path) ? next() : jsonPorDefecto(req, res, next)))

// Servir archivos estáticos temporales para previsualización en el frontend
app.use('/uploads/temp', express.static(path.join(process.cwd(), 'uploads/temp')))

// Cors
app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization']
}))

app.get('/', (req, res) => {
    res.send('API is running...')
})

setupSwagger(app)

// Nuevos Módulos Renovados v3
app.use('/api/pedidos', pedidoRouter)
app.use(
    '/api/webhooks',
    express.urlencoded({ extended: true }),
    webhookRouterV3
)
app.use('/api/tickets', ticketRouter)
app.use('/api/seo', seoRouter)
app.use('/api/cupones', cuponRouter)
app.use('/api/inventario', inventoryRouter)
app.use('/api/notificaciones', notificacionesRouter)
app.use('/api/resenas', resenasRouter)
app.use('/api/correos', correosRouter)
app.use('/api/clientes', clientesRouter)
app.use('/api/roles', rolesRouter)
app.use('/api/configuracion', configuracionRouter)
app.use('/api/reports/v3', reportsRouterV3)

// Version 2.0: Refactor to use controllers and services for products and sales
app.use('/api/products/v2', productRouterV2)
app.use('/api/sales/v2', saleRouterV2)
app.use('/api/cash/v2', cashRouter)
app.use('/api/users/v2', userRouterV2)
app.use('/api/slider-banners', sliderBannerRouter)
app.use('/api/collections', collectionRouter)
app.use('/api/claims', claimRouter)
app.use('/api/sections', sectionRouter)
app.use('/api/advertisements', advertisementRouter)
app.use('/api/attendance', attendanceRouter)
app.use('/api/pages', pageRouter)
app.use('/api/media', mediaRouter)

// Routers Legacy
app.use('/api/auth', authRouter)
app.use('/api/users', userRouter)
app.use('/api/category', categoryRouter)
app.use('/api/brands', brandRouter)
app.use('/api/products', productRouter)
app.use('/api/cart', cartRouter)
app.use('/api/orders', orderRouter)
app.use('/api/sales', saleRouter)
app.use('/api/lines', lineRouter)
app.use('/api/purchases', purchaseRouter)

// Middleware global for error handling 
app.use(globalErrorHandler)

export default app