-- CreateIndex
CREATE INDEX "Escalation_studentId_idx" ON "Escalation"("studentId");

-- CreateIndex
CREATE INDEX "Escalation_assignedMentorId_idx" ON "Escalation"("assignedMentorId");

-- CreateIndex
CREATE INDEX "AiAnswerRating_stepId_idx" ON "AiAnswerRating"("stepId");
