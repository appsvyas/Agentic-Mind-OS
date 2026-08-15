import { Router, type IRouter } from "express";
import healthRouter from "./health";
import jobsRouter from "./jobs";
import toolsRouter from "./tools";
import knowledgeRouter from "./knowledge";
import dashboardRouter from "./dashboard";
import mcpRouter from "./mcp";

const router: IRouter = Router();

router.use(healthRouter);
router.use(jobsRouter);
router.use(toolsRouter);
router.use(knowledgeRouter);
router.use(dashboardRouter);
router.use(mcpRouter);

export default router;
